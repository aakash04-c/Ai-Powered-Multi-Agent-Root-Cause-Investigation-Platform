"""Stage-2 RAG reranking service for incident evidence chunks.

Supports pluggable rerankers:
- `hybrid` (default): Offline Okapi BM25 + technical identifier matching + Reciprocal Rank Fusion (RRF)
  blended with Stage-1 bi-encoder vector similarity.
- `cohere`: Cohere Rerank API (`rerank-v3.5`).
- `jina`: Jina Reranker API (`jina-reranker-v2-base-multilingual`).
- `huggingface`: HuggingFace cross-encoder inference (`BAAI/bge-reranker-v2-m3`).
- `none`: Pass-through preserving Stage-1 vector similarity ordering.
"""

from collections import Counter
import logging
import math
import os
from pathlib import Path
import re
import time
from typing import Any, Callable, Dict, List, Optional, Sequence

from dotenv import load_dotenv
import httpx

from app.core.config import settings

for _env_path in (
    Path(__file__).resolve().parents[2] / ".env",
    Path(__file__).resolve().parents[3] / ".env",
    None,
):
    load_dotenv(_env_path, override=False)

logger = logging.getLogger(__name__)

DEFAULT_RERANKER_MODELS: Dict[str, str] = {
    "hybrid": "bm25-rrf-v1",
    "cohere": "rerank-v3.5",
    "jina": "jina-reranker-v2-base-multilingual",
    "huggingface": "BAAI/bge-reranker-v2-m3",
    "none": "none",
}

_STOPWORDS = frozenset(
    {
        "a",
        "an",
        "and",
        "are",
        "as",
        "at",
        "be",
        "by",
        "for",
        "from",
        "in",
        "is",
        "it",
        "of",
        "on",
        "or",
        "that",
        "the",
        "this",
        "to",
        "was",
        "with",
    }
)

_TOKEN_RE = re.compile(r"[A-Za-z0-9_.\-]+")
_CAMEL_SPLIT_RE = re.compile(r"(?<=[a-z0-9])(?=[A-Z])")


class RerankerError(RuntimeError):
    """Raised when a configured reranker fails in strict mode or is invalid."""


def _env_or_setting(key: str, default: str = "") -> str:
    val = os.getenv(key)
    if val is not None:
        return val.strip().strip('"').strip("'")
    setting_val = getattr(settings, key, default)
    return str(setting_val).strip() if setting_val is not None else default


def _resolve_reranker_config(
    provider: Optional[str] = None,
    model: Optional[str] = None,
) -> Dict[str, str]:
    resolved_provider = (
        provider or _env_or_setting("RERANKER_PROVIDER", "hybrid")
    ).lower()
    if resolved_provider not in DEFAULT_RERANKER_MODELS:
        raise RerankerError(
            f"Unsupported RERANKER_PROVIDER '{resolved_provider}'. "
            f"Expected one of: {', '.join(DEFAULT_RERANKER_MODELS)}"
        )

    env_model = _env_or_setting("RERANKER_MODEL", "")
    resolved_model = (
        model or env_model or DEFAULT_RERANKER_MODELS[resolved_provider]
    ).strip()

    api_key = _env_or_setting("RERANKER_API_KEY", "")
    if not api_key:
        if resolved_provider == "cohere":
            api_key = _env_or_setting("COHERE_API_KEY", "")
        elif resolved_provider == "jina":
            api_key = _env_or_setting("JINA_API_KEY", "")
        elif resolved_provider == "huggingface":
            api_key = _env_or_setting("HF_API_KEY", "") or _env_or_setting(
                "HUGGINGFACE_API_KEY", ""
            )

    return {
        "provider": resolved_provider,
        "model": resolved_model,
        "api_key": api_key,
    }


def _tokenize(text: str) -> List[str]:
    """Tokenizes text while expanding CamelCase, snake_case, and hyphenated identifiers."""
    if not text:
        return []

    tokens: List[str] = []
    for raw in _TOKEN_RE.findall(text):
        lowered = raw.lower().strip("._-")
        if not lowered:
            continue
        if lowered not in _STOPWORDS:
            tokens.append(lowered)

        # Also index sub-tokens for identifiers like CrashLoopBackOff, http_502_rate, HOTFIX-409.
        camel_expanded = _CAMEL_SPLIT_RE.sub(" ", raw)
        parts = re.split(r"[_\-.\s]+", camel_expanded)
        if len(parts) > 1:
            for part in parts:
                sub = part.lower().strip()
                if sub and sub != lowered and sub not in _STOPWORDS:
                    tokens.append(sub)
    return tokens


def _extract_identifiers(text: str) -> List[str]:
    """Extracts high-signal technical identifiers (digits, underscores, hyphens, CamelCase)."""
    ids: List[str] = []
    seen = set()
    for raw in _TOKEN_RE.findall(text or ""):
        cleaned = raw.strip("._-")
        if not cleaned:
            continue
        has_signal = (
            any(ch.isdigit() for ch in cleaned)
            or "_" in cleaned
            or "-" in cleaned
            or bool(_CAMEL_SPLIT_RE.search(cleaned))
        )
        lowered = cleaned.lower()
        if has_signal and lowered not in seen:
            seen.add(lowered)
            ids.append(lowered)
    return ids


def _chunk_document_text(chunk: Dict[str, Any]) -> str:
    """Formats chunk content and key metadata for reranking."""
    parts = [str(chunk.get("content") or "").strip()]
    service = str(chunk.get("service") or "").strip()
    rep_type = str(chunk.get("representation_type") or "").strip()
    ev_type = str(chunk.get("evidence_type") or "").strip()
    meta_tags = [t for t in (service, rep_type, ev_type) if t]
    if meta_tags:
        parts.append(" ".join(meta_tags))
    return "\n".join(p for p in parts if p)


def _compute_bm25_scores(
    query_tokens: List[str],
    doc_tokens_list: List[List[str]],
    k1: float = 1.5,
    b: float = 0.75,
) -> List[float]:
    if not query_tokens or not doc_tokens_list:
        return [0.0] * len(doc_tokens_list)

    num_docs = len(doc_tokens_list)
    doc_lengths = [len(tokens) for tokens in doc_tokens_list]
    avg_dl = sum(doc_lengths) / num_docs if num_docs else 0.0
    if avg_dl == 0.0:
        return [0.0] * num_docs

    doc_freqs: Counter[str] = Counter()
    term_counts: List[Counter[str]] = []
    for tokens in doc_tokens_list:
        counts = Counter(tokens)
        term_counts.append(counts)
        doc_freqs.update(counts.keys())

    unique_query_terms = list(dict.fromkeys(query_tokens))
    scores: List[float] = []
    for idx, counts in enumerate(term_counts):
        dl = doc_lengths[idx]
        score = 0.0
        for term in unique_query_terms:
            tf = counts.get(term, 0)
            if tf == 0:
                continue
            df = doc_freqs.get(term, 0)
            idf = math.log(1.0 + (num_docs - df + 0.5) / (df + 0.5))
            denom = tf + k1 * (1.0 - b + b * (dl / avg_dl))
            score += idf * ((tf * (k1 + 1.0)) / denom)
        scores.append(score)
    return scores


def _rerank_hybrid(
    query: str,
    chunks: List[Dict[str, Any]],
) -> List[float]:
    """Computes hybrid BM25 + identifier + RRF + vector similarity scores in [0.0, 1.0]."""
    query_tokens = _tokenize(query)
    unique_query_tokens = set(query_tokens)
    query_identifiers = _extract_identifiers(query)
    clean_query_lower = " ".join(query.lower().split())

    doc_texts = [_chunk_document_text(c) for c in chunks]
    doc_tokens_list = [_tokenize(text) for text in doc_texts]
    bm25_raw = _compute_bm25_scores(query_tokens, doc_tokens_list)
    max_bm25 = max(bm25_raw) if bm25_raw else 0.0

    vector_scores = [
        max(0.0, min(1.0, float(c.get("vector_score", c.get("similarity_score", 0.5)))))
        for c in chunks
    ]

    # Compute lexical + exact identifier coverage scores in [0.0, 1.0].
    lexical_scores: List[float] = []
    for idx, doc_tokens in enumerate(doc_tokens_list):
        norm_bm25 = (bm25_raw[idx] / max_bm25) if max_bm25 > 0.0 else 0.0
        doc_token_set = set(doc_tokens)
        doc_lower = " ".join(doc_texts[idx].lower().split())

        token_cov = (
            len(unique_query_tokens & doc_token_set) / len(unique_query_tokens)
            if unique_query_tokens
            else 0.0
        )
        id_cov = (
            sum(1 for ident in query_identifiers if ident in doc_lower)
            / len(query_identifiers)
            if query_identifiers
            else token_cov
        )
        phrase_bonus = 0.15 if (len(clean_query_lower) >= 8 and clean_query_lower in doc_lower) else 0.0

        lexical = min(1.0, 0.65 * norm_bm25 + 0.20 * token_cov + 0.15 * id_cov + phrase_bonus)
        lexical_scores.append(lexical)

    max_lexical = max(lexical_scores) if lexical_scores else 0.0
    if max_lexical == 0.0:
        # No lexical overlap in pool (pure semantic query): preserve bi-encoder vector ordering.
        return vector_scores

    # Rank positions (1-indexed) for Reciprocal Rank Fusion (RRF, k=60).
    vec_order = sorted(range(len(chunks)), key=lambda i: vector_scores[i], reverse=True)
    lex_order = sorted(range(len(chunks)), key=lambda i: lexical_scores[i], reverse=True)
    vec_rank = {idx: rank + 1 for rank, idx in enumerate(vec_order)}
    lex_rank = {idx: rank + 1 for rank, idx in enumerate(lex_order)}

    rrf_k = 60.0
    max_possible_rrf = 1.0 / (rrf_k + 1.0)
    final_scores: List[float] = []
    for idx in range(len(chunks)):
        rrf_raw = 0.5 * (1.0 / (rrf_k + vec_rank[idx])) + 0.5 * (1.0 / (rrf_k + lex_rank[idx]))
        norm_rrf = min(1.0, rrf_raw / max_possible_rrf)
        blended = (
            0.40 * vector_scores[idx]
            + 0.40 * lexical_scores[idx]
            + 0.20 * norm_rrf
        )
        final_scores.append(max(0.0, min(1.0, blended)))
    return final_scores


def _post_json_with_retries(
    url: str,
    headers: Dict[str, str],
    payload: Dict[str, Any],
    timeout: float = 30.0,
    max_attempts: int = 2,
) -> Any:
    last_exc: Optional[Exception] = None
    with httpx.Client(timeout=timeout) as client:
        for attempt in range(max_attempts):
            try:
                resp = client.post(url, headers=headers, json=payload)
            except httpx.ConnectError as exc:
                raise RerankerError(f"Reranker host unreachable: {exc}") from exc
            except httpx.HTTPError as exc:
                last_exc = exc
                if attempt < max_attempts - 1:
                    time.sleep(1.0)
                    continue
                raise RerankerError(f"Reranker HTTP request failed: {exc}") from exc

            if resp.status_code in (429, 500, 502, 503, 504) and attempt < max_attempts - 1:
                time.sleep(1.5)
                continue

            if resp.status_code >= 400:
                raise RerankerError(
                    f"Reranker API error HTTP {resp.status_code}: {resp.text[:300]}"
                )

            try:
                return resp.json()
            except ValueError as exc:
                raise RerankerError("Reranker API returned invalid JSON.") from exc

    raise RerankerError(f"Reranker request failed: {last_exc}")


def _rerank_cohere_or_jina(
    endpoint: str,
    query: str,
    chunks: List[Dict[str, Any]],
    config: Dict[str, str],
    timeout: float,
) -> List[float]:
    api_key = config["api_key"]
    if not api_key:
        raise RerankerError(f"API key missing for reranker provider '{config['provider']}'.")

    documents = [_chunk_document_text(c) for c in chunks]
    headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
    payload = {
        "model": config["model"],
        "query": query,
        "documents": documents,
        "top_n": len(documents),
    }
    data = _post_json_with_retries(endpoint, headers, payload, timeout=timeout)
    results = data.get("results")
    if not isinstance(results, list):
        raise RerankerError(f"Unexpected {config['provider']} rerank response shape.")

    scores = [0.0] * len(chunks)
    for row in results:
        if not isinstance(row, dict):
            continue
        idx = row.get("index")
        if isinstance(idx, int) and 0 <= idx < len(chunks):
            scores[idx] = max(0.0, min(1.0, float(row.get("relevance_score", 0.0))))
    return scores


def _rerank_cohere(
    query: str, chunks: List[Dict[str, Any]], config: Dict[str, str], timeout: float
) -> List[float]:
    return _rerank_cohere_or_jina(
        "https://api.cohere.com/v2/rerank", query, chunks, config, timeout
    )


def _rerank_jina(
    query: str, chunks: List[Dict[str, Any]], config: Dict[str, str], timeout: float
) -> List[float]:
    return _rerank_cohere_or_jina(
        "https://api.jina.ai/v1/rerank", query, chunks, config, timeout
    )


def _sigmoid(val: float) -> float:
    if val >= 0:
        z = math.exp(-val)
        return 1.0 / (1.0 + z)
    z = math.exp(val)
    return z / (1.0 + z)


def _rerank_huggingface(
    query: str, chunks: List[Dict[str, Any]], config: Dict[str, str], timeout: float
) -> List[float]:
    api_key = config["api_key"]
    if not api_key:
        raise RerankerError("HF_API_KEY (or RERANKER_API_KEY) is not configured.")

    url = f"https://router.huggingface.co/hf-inference/models/{config['model']}"
    headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
    inputs = [{"text": query, "text_pair": _chunk_document_text(c)} for c in chunks]
    data = _post_json_with_retries(url, headers, {"inputs": inputs}, timeout=timeout)

    if not isinstance(data, list) or len(data) != len(chunks):
        raise RerankerError("Unexpected HuggingFace reranker response shape.")

    scores: List[float] = []
    for item in data:
        raw_score: Optional[float] = None
        if isinstance(item, (int, float)):
            raw_score = float(item)
        elif isinstance(item, list) and item and isinstance(item[0], dict):
            raw_score = float(item[0].get("score", 0.0))
        elif isinstance(item, dict) and "score" in item:
            raw_score = float(item["score"])

        if raw_score is None:
            raise RerankerError("Unexpected HuggingFace reranker score entry.")
        prob = raw_score if 0.0 <= raw_score <= 1.0 else _sigmoid(raw_score)
        scores.append(max(0.0, min(1.0, prob)))
    return scores


_EXTERNAL_HANDLERS: Dict[
    str, Callable[[str, List[Dict[str, Any]], Dict[str, str], float], List[float]]
] = {
    "cohere": _rerank_cohere,
    "jina": _rerank_jina,
    "huggingface": _rerank_huggingface,
}


def rerank_chunks(
    query: str,
    chunks: Sequence[Dict[str, Any]],
    *,
    top_k: Optional[int] = None,
    provider: Optional[str] = None,
    model: Optional[str] = None,
    strict: bool = False,
    timeout: float = 30.0,
) -> List[Dict[str, Any]]:
    """Reranks Stage-1 candidate chunks for higher precision and returns top_k results.

    Preserves `vector_score` on each chunk and updates `rerank_score`,
    `similarity_score` (effective final score), and `rerank_provider`.
    """
    if not chunks:
        return []

    clean_query = (query or "").strip()
    candidate_list = [dict(c) for c in chunks]
    limit = len(candidate_list) if top_k is None else max(1, int(top_k))

    config = _resolve_reranker_config(provider=provider, model=model)
    active_provider = config["provider"]

    if not clean_query or active_provider == "none":
        for chunk in candidate_list:
            vec_score = float(chunk.get("vector_score", chunk.get("similarity_score", 0.0)))
            chunk["vector_score"] = round(vec_score, 4)
            chunk["rerank_score"] = round(vec_score, 4)
            chunk["similarity_score"] = round(vec_score, 4)
            chunk["rerank_provider"] = "none"
        return candidate_list[:limit]

    scores: Optional[List[float]] = None
    used_provider = active_provider

    if active_provider in _EXTERNAL_HANDLERS:
        if not config["api_key"]:
            msg = (
                f"No API key configured for reranker provider '{active_provider}'. "
                "Falling back to 'hybrid' reranker."
            )
            if strict:
                raise RerankerError(msg)
            logger.info(msg)
            used_provider = "hybrid"
        else:
            try:
                scores = _EXTERNAL_HANDLERS[active_provider](
                    clean_query, candidate_list, config, timeout
                )
            except RerankerError as exc:
                if strict:
                    raise
                logger.warning(
                    "Reranker '%s' failed (%s); falling back to 'hybrid' reranker.",
                    active_provider,
                    exc,
                )
                used_provider = "hybrid"

    if scores is None:
        scores = _rerank_hybrid(clean_query, candidate_list)
        used_provider = "hybrid"

    for chunk, r_score in zip(candidate_list, scores):
        vec_score = float(chunk.get("vector_score", chunk.get("similarity_score", 0.0)))
        rounded_rerank = round(float(r_score), 4)
        chunk["vector_score"] = round(vec_score, 4)
        chunk["rerank_score"] = rounded_rerank
        chunk["similarity_score"] = rounded_rerank
        chunk["rerank_provider"] = used_provider

    candidate_list.sort(
        key=lambda c: (float(c.get("rerank_score", 0.0)), float(c.get("vector_score", 0.0))),
        reverse=True,
    )
    return candidate_list[:limit]
