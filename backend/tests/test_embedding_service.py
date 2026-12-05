from unittest.mock import MagicMock
import pytest

from app.services.embedding_service import (
    EmbeddingClientError,
    cosine_similarity,
    generate_embedding,
    generate_embeddings_batch,
)


def _mock_httpx_client(monkeypatch, responses):
    """Patches httpx.Client so sequential POST calls return predefined (status, json) responses."""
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

    monkeypatch.setattr("app.services.embedding_service.httpx.Client", DummyClient)
    return calls


def test_missing_api_key_falls_back_to_mock_unless_strict(monkeypatch):
    monkeypatch.setenv("EMBEDDING_PROVIDER", "gemini")
    monkeypatch.setenv("GEMINI_API_KEY", "")
    monkeypatch.setenv("EMBEDDING_API_KEY", "")

    vec = generate_embedding("pod crashloop backoff", dim=1536)
    assert len(vec) == 1536
    assert pytest.approx(cosine_similarity(vec, vec), 0.001) == 1.0

    with pytest.raises(EmbeddingClientError):
        generate_embedding("pod crashloop backoff", dim=1536, strict=True)


def test_gemini_single_and_batch_embeddings(monkeypatch):
    monkeypatch.setenv("EMBEDDING_PROVIDER", "gemini")
    monkeypatch.setenv("EMBEDDING_MODEL", "gemini-embedding-001")
    monkeypatch.setenv("GEMINI_API_KEY", "test-gemini-key")

    calls = _mock_httpx_client(
        monkeypatch,
        [
            (200, {"embedding": {"values": [3.0, 4.0, 0.0, 0.0]}}),
            (
                200,
                {
                    "embeddings": [
                        {"values": [1.0, 0.0, 0.0, 0.0]},
                        {"values": [0.0, 1.0, 0.0, 0.0]},
                    ]
                },
            ),
        ],
    )

    single = generate_embedding("oom killer", dim=4)
    assert single == [0.6, 0.8, 0.0, 0.0]
    assert calls[0]["url"].endswith("models/gemini-embedding-001:embedContent")
    assert calls[0]["headers"]["x-goog-api-key"] == "test-gemini-key"

    batch = generate_embeddings_batch(["alpha", "   ", "beta"], dim=4)
    assert len(batch) == 3
    assert batch[0] == [1.0, 0.0, 0.0, 0.0]
    assert batch[1] == [0.0, 0.0, 0.0, 0.0]
    assert batch[2] == [0.0, 1.0, 0.0, 0.0]
    assert calls[1]["url"].endswith("models/gemini-embedding-001:batchEmbedContents")
    assert len(calls[1]["json"]["requests"]) == 2


def test_openai_batch_sorts_by_index(monkeypatch):
    monkeypatch.setenv("EMBEDDING_PROVIDER", "openai")
    monkeypatch.setenv("EMBEDDING_MODEL", "text-embedding-3-small")
    monkeypatch.setenv("OPENAI_API_KEY", "sk-test")

    calls = _mock_httpx_client(
        monkeypatch,
        [
            (
                200,
                {
                    "data": [
                        {"index": 1, "embedding": [0.0, 5.0]},
                        {"index": 0, "embedding": [3.0, 4.0]},
                    ]
                },
            )
        ],
    )

    vecs = generate_embeddings_batch(["first", "second"], dim=2)
    assert vecs == [[0.6, 0.8], [0.0, 1.0]]
    assert calls[0]["url"] == "https://api.openai.com/v1/embeddings"
    assert calls[0]["json"]["dimensions"] == 2


def test_ollama_zero_pads_to_target_dim(monkeypatch):
    monkeypatch.setenv("EMBEDDING_PROVIDER", "ollama")
    monkeypatch.setenv("EMBEDDING_MODEL", "nomic-embed-text")
    monkeypatch.setenv("OLLAMA_BASE_URL", "http://localhost:11434/")

    calls = _mock_httpx_client(
        monkeypatch,
        [(200, {"embeddings": [[3.0, 4.0], [6.0, 8.0]]})],
    )

    vecs = generate_embeddings_batch(["db timeout", "db lock"], dim=4)
    assert calls[0]["url"] == "http://localhost:11434/api/embed"
    assert vecs == [[0.6, 0.8, 0.0, 0.0], [0.6, 0.8, 0.0, 0.0]]
    assert pytest.approx(cosine_similarity(vecs[0], vecs[1]), 0.001) == 1.0


def test_huggingface_mean_pooling(monkeypatch):
    monkeypatch.setenv("EMBEDDING_PROVIDER", "huggingface")
    monkeypatch.setenv("EMBEDDING_MODEL", "BAAI/bge-small-en-v1.5")
    monkeypatch.setenv("HF_API_KEY", "hf-test")

    _mock_httpx_client(
        monkeypatch,
        [(200, [[[1.0, 0.0], [1.0, 2.0]]])],
    )

    vec = generate_embedding("tls handshake failed", dim=2)
    # Mean pooled -> [1.0, 1.0], normalized -> [0.707107, 0.707107]
    assert pytest.approx(vec[0], 0.0001) == 0.707107
    assert pytest.approx(vec[1], 0.0001) == 0.707107


def test_http_error_fallback_vs_strict(monkeypatch):
    monkeypatch.setenv("EMBEDDING_PROVIDER", "openai")
    monkeypatch.setenv("OPENAI_API_KEY", "sk-test")

    _mock_httpx_client(
        monkeypatch,
        [
            (401, {"error": "invalid api key"}),
            (401, {"error": "invalid api key"}),
        ],
    )

    fallback_vec = generate_embedding("test fallback", dim=1536, strict=False)
    assert len(fallback_vec) == 1536

    with pytest.raises(EmbeddingClientError):
        generate_embedding("test strict", dim=1536, strict=True)
