from datetime import datetime, timezone
from unittest.mock import MagicMock, patch
import uuid

import pytest

from app.db.models import EvidenceChunk
from app.services.rag_retriever import search_chunks
from app.services.reranker import RerankerError, rerank_chunks


def _mock_httpx_client(monkeypatch, responses):
    calls = []
    resp_iter = iter(responses)

    class DummyClient:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, url, headers=None, json=None):
            calls.append({"url": url, "headers": headers or {}, "json": json})
            status_code, body = next(resp_iter)
            resp = MagicMock()
            resp.status_code = status_code
            resp.headers = {}
            resp.text = str(body)
            resp.json.return_value = body
            return resp

    monkeypatch.setattr("app.services.reranker.httpx.Client", DummyClient)
    return calls


def test_hybrid_reranker_promotes_exact_incident_identifiers():
    chunks = [
        {
            "chunk_id": "C-NOISE",
            "content": "Routine service health check succeeded across all regions",
            "service": "billing-service",
            "representation_type": "log_cluster",
            "evidence_type": "application_log",
            "similarity_score": 0.78,
        },
        {
            "chunk_id": "C-EXACT",
            "content": "HOTFIX-409 triggered ConfigurationError in order-service CrashLoopBackOff",
            "service": "order-service",
            "representation_type": "jira_summary",
            "evidence_type": "ticket",
            "similarity_score": 0.72,
        },
    ]

    reranked = rerank_chunks(
        "Did HOTFIX-409 cause ConfigurationError on order-service?",
        chunks,
        top_k=2,
        provider="hybrid",
    )

    assert [c["chunk_id"] for c in reranked] == ["C-EXACT", "C-NOISE"]
    assert reranked[0]["rerank_provider"] == "hybrid"
    assert reranked[0]["vector_score"] == 0.72
    assert reranked[0]["rerank_score"] == reranked[0]["similarity_score"]
    assert reranked[0]["rerank_score"] > reranked[1]["rerank_score"]


def test_hybrid_reranker_preserves_vector_order_when_no_lexical_overlap():
    chunks = [
        {"chunk_id": "C1", "content": "alpha beta", "similarity_score": 0.88},
        {"chunk_id": "C2", "content": "gamma delta", "similarity_score": 0.61},
    ]

    reranked = rerank_chunks("unrelated semantic phrasing", chunks, provider="hybrid")
    assert [c["chunk_id"] for c in reranked] == ["C1", "C2"]
    assert reranked[0]["rerank_score"] == 0.88
    assert reranked[1]["rerank_score"] == 0.61


def test_cohere_and_jina_rerankers(monkeypatch):
    monkeypatch.setenv("COHERE_API_KEY", "cohere-key")
    monkeypatch.setenv("JINA_API_KEY", "jina-key")

    calls = _mock_httpx_client(
        monkeypatch,
        [
            (
                200,
                {
                    "results": [
                        {"index": 1, "relevance_score": 0.96},
                        {"index": 0, "relevance_score": 0.21},
                    ]
                },
            ),
            (
                200,
                {
                    "results": [
                        {"index": 0, "relevance_score": 0.91},
                        {"index": 1, "relevance_score": 0.34},
                    ]
                },
            ),
        ],
    )

    chunks = [
        {"chunk_id": "C0", "content": "first chunk", "similarity_score": 0.8},
        {"chunk_id": "C1", "content": "second chunk", "similarity_score": 0.6},
    ]

    cohere_out = rerank_chunks("query", chunks, provider="cohere")
    assert [c["chunk_id"] for c in cohere_out] == ["C1", "C0"]
    assert cohere_out[0]["rerank_provider"] == "cohere"
    assert calls[0]["url"] == "https://api.cohere.com/v2/rerank"

    jina_out = rerank_chunks("query", chunks, provider="jina")
    assert [c["chunk_id"] for c in jina_out] == ["C0", "C1"]
    assert jina_out[0]["rerank_provider"] == "jina"
    assert calls[1]["url"] == "https://api.jina.ai/v1/rerank"


def test_huggingface_reranker_and_fallback_vs_strict(monkeypatch):
    monkeypatch.setenv("HF_API_KEY", "")
    monkeypatch.setenv("RERANKER_API_KEY", "")

    chunks = [
        {"chunk_id": "C0", "content": "unrelated metric", "similarity_score": 0.8},
        {"chunk_id": "C1", "content": "TLS handshake failure", "similarity_score": 0.7},
    ]

    # Missing key falls back to hybrid unless strict=True
    fallback = rerank_chunks("TLS handshake", chunks, provider="huggingface", strict=False)
    assert fallback[0]["chunk_id"] == "C1"
    assert fallback[0]["rerank_provider"] == "hybrid"

    with pytest.raises(RerankerError):
        rerank_chunks("TLS handshake", chunks, provider="huggingface", strict=True)

    # Valid HuggingFace logit response
    monkeypatch.setenv("HF_API_KEY", "hf-key")
    _mock_httpx_client(monkeypatch, [(200, [[{"score": -2.0}], [{"score": 3.0}]])])
    hf_out = rerank_chunks("TLS handshake", chunks, provider="huggingface", strict=True)
    assert [c["chunk_id"] for c in hf_out] == ["C1", "C0"]
    assert hf_out[0]["rerank_provider"] == "huggingface"
    assert hf_out[0]["rerank_score"] > 0.9


def test_search_chunks_two_stage_reranking_vs_disabled():
    inc_id = uuid.uuid4()
    now = datetime.now(timezone.utc)

    # Stage-1 vector scores intentionally favor C-VEC, while query matches C-LEX lexically.
    c_vec = EvidenceChunk(
        chunk_id=uuid.uuid4(),
        incident_id=inc_id,
        content="Generic dashboard request summary",
        embedding=[1.0, 0.0, 0.0, 0.0],
        representation_type="log_cluster",
        evidence_type="application_log",
        service="web-ui",
        time_range_start=now,
        time_range_end=now,
        source_evidence_ids=["ev-vec"],
        metadata_={},
    )
    c_lex = EvidenceChunk(
        chunk_id=uuid.uuid4(),
        incident_id=inc_id,
        content="OOMKilled on inventory-sync-worker due to unclosed DB connection leak",
        embedding=[0.6, 0.8, 0.0, 0.0],
        representation_type="log_cluster",
        evidence_type="application_log",
        service="inventory-sync-service",
        time_range_start=now,
        time_range_end=now,
        source_evidence_ids=["ev-lex"],
        metadata_={},
    )

    mock_db = MagicMock()
    mock_db.execute.return_value.scalars.return_value.all.return_value = [c_vec, c_lex]

    with patch("app.services.rag_retriever.generate_embedding", return_value=[1.0, 0.0, 0.0, 0.0]):
        reranked_top1 = search_chunks(
            mock_db,
            inc_id,
            query="OOMKilled inventory-sync-worker DB connection leak",
            top_k=1,
            rerank=True,
            reranker_provider="hybrid",
        )
        no_rerank_top1 = search_chunks(
            mock_db,
            inc_id,
            query="OOMKilled inventory-sync-worker DB connection leak",
            top_k=1,
            rerank=False,
        )

    assert len(reranked_top1) == 1
    assert reranked_top1[0]["chunk_id"] == str(c_lex.chunk_id)
    assert reranked_top1[0]["rerank_provider"] == "hybrid"
    assert reranked_top1[0]["vector_score"] < 1.0

    assert len(no_rerank_top1) == 1
    assert no_rerank_top1[0]["chunk_id"] == str(c_vec.chunk_id)
    assert no_rerank_top1[0]["rerank_provider"] == "none"
