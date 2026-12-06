"""Embedding service providing vector representations for evidence chunks and queries.

Supports pluggable embedding model providers (Gemini, OpenAI, Ollama, HuggingFace,
and deterministic Mock fallback) with batch generation, dimension alignment, and
L2 unit normalization for accurate cosine similarity.
"""

import hashlib
import logging
import math
import os
from pathlib import Path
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

DEFAULT_EMBEDDING_MODELS: Dict[str, str] = {
    "gemini": "gemini-embedding-001",
    "openai": "text-embedding-3-small",
    "ollama": "nomic-embed-text",
    "huggingface": "BAAI/bge-small-en-v1.5",
    "mock": "sha256-mock",
}


class EmbeddingClientError(RuntimeError):
    """Raised when an embedding provider fails in strict mode or is misconfigured."""


def _env_or_setting(key: str, default: str = "") -> str:
    val = os.getenv(key)
    if val is not None:
        return val.strip().strip('"').strip("'")
    setting_val = getattr(settings, key, default)
    return str(setting_val).strip() if setting_val is not None else default


def _resolve_dim(dim: Optional[int]) -> int:
    if dim is not None:
        return int(dim)
    raw = _env_or_setting("EMBEDDING_DIM", "1536")
    try:
        parsed = int(raw)
        return parsed if parsed > 0 else 1536
    except ValueError:
        return 1536


def _resolve_provider_config(
    provider: Optional[str] = None,
    model: Optional[str] = None,
) -> Dict[str, str]:
    resolved_provider = (provider or _env_or_setting("EMBEDDING_PROVIDER", "gemini")).lower()
    if resolved_provider not in DEFAULT_EMBEDDING_MODELS:
        raise EmbeddingClientError(
            f"Unsupported EMBEDDING_PROVIDER '{resolved_provider}'. "
            f"Expected one of: {', '.join(DEFAULT_EMBEDDING_MODELS)}"
        )

    env_model = _env_or_setting("EMBEDDING_MODEL", "")
    resolved_model = (model or env_model or DEFAULT_EMBEDDING_MODELS[resolved_provider]).strip()

    api_key = _env_or_setting("EMBEDDING_API_KEY", "")
    if not api_key:
        if resolved_provider == "gemini":
            api_key = _env_or_setting("GEMINI_API_KEY", "")
        elif resolved_provider == "openai":
            api_key = _env_or_setting("OPENAI_API_KEY", "")
        elif resolved_provider == "huggingface":
            api_key = _env_or_setting("HF_API_KEY", "") or _env_or_setting("HUGGINGFACE_API_KEY", "")

    return {
        "provider": resolved_provider,
        "model": resolved_model,
        "api_key": api_key,
        "ollama_base_url": _env_or_setting("OLLAMA_BASE_URL", "http://localhost:11434").rstrip("/"),
    }


def _generate_mock_embedding(text: str, dim: int = 1536) -> List[float]:
    """Deterministic SHA-256 projection for offline development and tests."""
    clean_text = text.strip()
    if not clean_text:
        return [0.0] * dim

    seed_hash = hashlib.sha256(clean_text.encode("utf-8")).digest()
    raw_values = [((seed_hash[i % len(seed_hash)] / 127.5) - 1.0) for i in range(dim)]
    return _align_and_normalize(raw_values, dim)


def _align_and_normalize(vector: Sequence[float], dim: int) -> List[float]:
    """Aligns vector length to `dim` and L2-normalizes to unit length."""
    values = [float(x) for x in vector]
    if len(values) < dim:
        # Zero-padding preserves exact dot products and norms for cosine similarity.
        values.extend([0.0] * (dim - len(values)))
    elif len(values) > dim:
        values = values[:dim]

    norm = math.sqrt(sum(x * x for x in values))
    if norm == 0.0:
        return [0.0] * dim
    return [round(x / norm, 6) for x in values]


def _retry_wait_seconds(resp: httpx.Response, attempt: int) -> float:
    retry_after = resp.headers.get("retry-after")
    if retry_after:
        try:
            return min(max(float(retry_after), 1.0), 30.0)
        except ValueError:
            pass
    return min(2.0 ** attempt, 16.0)


def _post_json_with_retries(
    url: str,
    headers: Dict[str, str],
    payload: Dict[str, Any],
    timeout: float = 60.0,
    max_attempts: int = 3,
) -> Any:
    last_exc: Optional[Exception] = None
    with httpx.Client(timeout=timeout) as client:
        for attempt in range(max_attempts):
            try:
                resp = client.post(url, headers=headers, json=payload)
            except httpx.ConnectError as exc:
                # Don't stall offline runs/tests sleeping when a local or remote host is unreachable.
                raise EmbeddingClientError(f"Embedding host unreachable: {exc}") from exc
            except httpx.HTTPError as exc:
                last_exc = exc
                if attempt < max_attempts - 1:
                    time.sleep(min(2.0 ** attempt, 8.0))
                    continue
                raise EmbeddingClientError(f"Embedding HTTP request failed: {exc}") from exc

            if resp.status_code in (429, 500, 502, 503, 504) and attempt < max_attempts - 1:
                time.sleep(_retry_wait_seconds(resp, attempt))
                continue

            if resp.status_code >= 400:
                raise EmbeddingClientError(
                    f"Embedding API error HTTP {resp.status_code}: {resp.text[:300]}"
                )

            try:
                return resp.json()
            except ValueError as exc:
                raise EmbeddingClientError("Embedding API returned invalid JSON.") from exc

    raise EmbeddingClientError(f"Embedding request failed: {last_exc}")


def _embed_gemini_batch(
    texts: List[str], config: Dict[str, str], dim: int, timeout: float
) -> List[List[float]]:
    api_key = config["api_key"]
    if not api_key:
        raise EmbeddingClientError("GEMINI_API_KEY (or EMBEDDING_API_KEY) is not configured.")

    model_name = config["model"].removeprefix("models/")
    full_model = f"models/{model_name}"
    headers = {"x-goog-api-key": api_key, "Content-Type": "application/json"}

    if len(texts) == 1:
        url = f"https://generativelanguage.googleapis.com/v1beta/{full_model}:embedContent"
        payload: Dict[str, Any] = {
            "model": full_model,
            "content": {"parts": [{"text": texts[0]}]},
            "outputDimensionality": dim,
        }
        data = _post_json_with_retries(url, headers, payload, timeout=timeout)
        values = data.get("embedding", {}).get("values")
        if not isinstance(values, list):
            raise EmbeddingClientError("Unexpected Gemini embedContent response shape.")
        return [_align_and_normalize(values, dim)]

    url = f"https://generativelanguage.googleapis.com/v1beta/{full_model}:batchEmbedContents"
    payload = {
        "requests": [
            {
                "model": full_model,
                "content": {"parts": [{"text": t}]},
                "outputDimensionality": dim,
            }
            for t in texts
        ]
    }
    data = _post_json_with_retries(url, headers, payload, timeout=timeout)
    embeddings = data.get("embeddings")
    if not isinstance(embeddings, list) or len(embeddings) != len(texts):
        raise EmbeddingClientError("Unexpected Gemini batchEmbedContents response shape.")
    return [_align_and_normalize(item.get("values", []), dim) for item in embeddings]


def _embed_openai_batch(
    texts: List[str], config: Dict[str, str], dim: int, timeout: float
) -> List[List[float]]:
    api_key = config["api_key"]
    if not api_key:
        raise EmbeddingClientError("OPENAI_API_KEY (or EMBEDDING_API_KEY) is not configured.")

    model = config["model"]
    headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
    payload: Dict[str, Any] = {"model": model, "input": texts}
    if "ada-002" not in model:
        payload["dimensions"] = dim

    data = _post_json_with_retries(
        "https://api.openai.com/v1/embeddings", headers, payload, timeout=timeout
    )
    rows = data.get("data")
    if not isinstance(rows, list) or len(rows) != len(texts):
        raise EmbeddingClientError("Unexpected OpenAI embeddings response shape.")
    rows_sorted = sorted(rows, key=lambda r: r.get("index", 0))
    return [_align_and_normalize(row.get("embedding", []), dim) for row in rows_sorted]


def _embed_ollama_batch(
    texts: List[str], config: Dict[str, str], dim: int, timeout: float
) -> List[List[float]]:
    url = f"{config['ollama_base_url']}/api/embed"
    payload = {"model": config["model"], "input": texts}
    data = _post_json_with_retries(
        url, {"Content-Type": "application/json"}, payload, timeout=timeout
    )
    embeddings = data.get("embeddings")
    if not isinstance(embeddings, list) or len(embeddings) != len(texts):
        raise EmbeddingClientError("Unexpected Ollama /api/embed response shape.")
    return [_align_and_normalize(vec, dim) for vec in embeddings]


def _mean_pool_token_vectors(token_vectors: List[List[float]]) -> List[float]:
    if not token_vectors:
        return []
    width = len(token_vectors[0])
    sums = [0.0] * width
    for tok in token_vectors:
        for i, val in enumerate(tok):
            sums[i] += float(val)
    count = float(len(token_vectors))
    return [s / count for s in sums]


def _embed_huggingface_batch(
    texts: List[str], config: Dict[str, str], dim: int, timeout: float
) -> List[List[float]]:
    api_key = config["api_key"]
    if not api_key:
        raise EmbeddingClientError("HF_API_KEY (or EMBEDDING_API_KEY) is not configured.")

    url = (
        f"https://router.huggingface.co/hf-inference/models/"
        f"{config['model']}/pipeline/feature-extraction"
    )
    headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
    data = _post_json_with_retries(url, headers, {"inputs": texts}, timeout=timeout)
    if not isinstance(data, list) or len(data) != len(texts):
        raise EmbeddingClientError("Unexpected HuggingFace feature-extraction response shape.")

    vectors: List[List[float]] = []
    for item in data:
        if item and isinstance(item[0], list):
            item = _mean_pool_token_vectors(item)
        vectors.append(_align_and_normalize(item, dim))
    return vectors


_PROVIDER_HANDLERS: Dict[str, Callable[[List[str], Dict[str, str], int, float], List[List[float]]]] = {
    "gemini": _embed_gemini_batch,
    "openai": _embed_openai_batch,
    "ollama": _embed_ollama_batch,
    "huggingface": _embed_huggingface_batch,
}


def generate_embeddings_batch(
    texts: Sequence[str],
    dim: Optional[int] = None,
    *,
    provider: Optional[str] = None,
    model: Optional[str] = None,
    strict: bool = False,
    batch_size: int = 64,
    timeout: float = 60.0,
) -> List[List[float]]:
    """Generates normalized embeddings for a sequence of texts.

    Uses the configured embedding provider (`EMBEDDING_PROVIDER`) and falls back to
    deterministic mock embeddings when unconfigured or offline (unless `strict=True`).
    """
    effective_dim = _resolve_dim(dim)
    if not texts:
        return []

    results: List[Optional[List[float]]] = [None] * len(texts)
    non_empty_indices: List[int] = []
    non_empty_texts: List[str] = []
    for idx, text in enumerate(texts):
        clean = (text or "").strip()
        if not clean:
            results[idx] = [0.0] * effective_dim
        else:
            non_empty_indices.append(idx)
            non_empty_texts.append(clean)

    if not non_empty_texts:
        return [vec if vec is not None else [0.0] * effective_dim for vec in results]

    config = _resolve_provider_config(provider=provider, model=model)
    active_provider = config["provider"]

    if active_provider == "mock":
        for idx, clean in zip(non_empty_indices, non_empty_texts):
            results[idx] = _generate_mock_embedding(clean, effective_dim)
        return [vec if vec is not None else [0.0] * effective_dim for vec in results]

    # Cloud API providers require an API key; fall back cleanly in dev/test when missing.
    if active_provider in ("gemini", "openai", "huggingface") and not config["api_key"]:
        msg = (
            f"No API key configured for embedding provider '{active_provider}'. "
            "Using deterministic mock embeddings fallback."
        )
        if strict:
            raise EmbeddingClientError(msg)
        logger.info(msg)
        for idx, clean in zip(non_empty_indices, non_empty_texts):
            results[idx] = _generate_mock_embedding(clean, effective_dim)
        return [vec if vec is not None else [0.0] * effective_dim for vec in results]

    handler = _PROVIDER_HANDLERS[active_provider]
    step = max(1, int(batch_size))

    try:
        generated: List[List[float]] = []
        for start in range(0, len(non_empty_texts), step):
            chunk = non_empty_texts[start : start + step]
            generated.extend(handler(chunk, config, effective_dim, timeout))

        for idx, vec in zip(non_empty_indices, generated):
            results[idx] = vec
    except EmbeddingClientError as exc:
        if strict:
            raise
        logger.warning(
            "Embedding provider '%s' (%s) failed (%s); falling back to mock embeddings.",
            active_provider,
            config["model"],
            exc,
        )
        for idx, clean in zip(non_empty_indices, non_empty_texts):
            results[idx] = _generate_mock_embedding(clean, effective_dim)

    return [vec if vec is not None else [0.0] * effective_dim for vec in results]


def generate_embedding(
    text: str,
    dim: Optional[int] = None,
    *,
    provider: Optional[str] = None,
    model: Optional[str] = None,
    strict: bool = False,
) -> List[float]:
    """Generates a normalized float vector for the given text."""
    effective_dim = _resolve_dim(dim)
    if not (text or "").strip():
        return [0.0] * effective_dim
    return generate_embeddings_batch(
        [text],
        dim=effective_dim,
        provider=provider,
        model=model,
        strict=strict,
    )[0]


def cosine_similarity(v1: List[float], v2: List[float]) -> float:
    """Computes cosine similarity between two unit vectors (returns 0.0 to 1.0)."""
    if not v1 or not v2 or len(v1) != len(v2):
        return 0.0

    dot = sum(a * b for a, b in zip(v1, v2))
    norm1 = math.sqrt(sum(a * a for a in v1))
    norm2 = math.sqrt(sum(b * b for b in v2))

    if norm1 == 0 or norm2 == 0:
        return 0.0

    raw_sim = dot / (norm1 * norm2)
    normalized_sim = (raw_sim + 1.0) / 2.0
    return max(0.0, min(1.0, normalized_sim))
