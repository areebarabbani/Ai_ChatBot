"""Local embedding service powered by Ollama's /api/embed endpoint.

Never calls external cloud APIs. Uses the exact same embedding model for both
document chunks and user questions so vectors stay in the same semantic space.
"""

from __future__ import annotations

import math
from typing import Sequence

import httpx

from config import EMBED_BATCH_SIZE, EMBED_TIMEOUT_SECONDS, OLLAMA_BASE_URL, OLLAMA_EMBED_MODEL


class EmbeddingError(RuntimeError):
    """Raised when local embedding generation fails or returns invalid data."""


def cosine_similarity(a: Sequence[float], b: Sequence[float]) -> float:
    """Compute cosine similarity between two equal-length vectors."""
    if len(a) != len(b):
        raise EmbeddingError(
            f"Vector dimension mismatch: got {len(a)} and {len(b)}. "
            "Never mix embeddings from different models."
        )
    dot = sum(x * y for x, y in zip(a, b))
    norm_a = math.sqrt(sum(x * x for x in a))
    norm_b = math.sqrt(sum(y * y for y in b))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return dot / (norm_a * norm_b)


class OllamaEmbeddingService:
    """Generates consistent, batched vector embeddings using local Ollama."""

    def __init__(
        self,
        base_url: str = OLLAMA_BASE_URL,
        model: str = OLLAMA_EMBED_MODEL,
        batch_size: int = EMBED_BATCH_SIZE,
        timeout_seconds: float = EMBED_TIMEOUT_SECONDS,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.model = model
        self.batch_size = max(1, batch_size)
        self.timeout_seconds = timeout_seconds
        self._expected_dim: int | None = None

    async def check_model_available(self) -> bool:
        """Return True if the configured embedding model is installed locally."""
        url = f"{self.base_url}/api/tags"
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                response = await client.get(url)
                response.raise_for_status()
        except httpx.HTTPError as exc:
            raise EmbeddingError(
                f"Cannot reach local Ollama at {self.base_url}. "
                "Start Ollama with 'ollama serve' and try again."
            ) from exc

        data = response.json()
        installed = [m.get("name", "") for m in data.get("models", [])]
        return any(
            name == self.model or name == f"{self.model}:latest" or name.split(":")[0] == self.model
            for name in installed
        )

    async def embed_texts(self, texts: Sequence[str]) -> list[list[float]]:
        """Embed a sequence of texts in batches and validate vector dimensions."""
        cleaned = [t.strip() for t in texts]
        if not cleaned:
            return []
        if any(not t for t in cleaned):
            raise EmbeddingError("Cannot generate an embedding for empty text.")

        all_vectors: list[list[float]] = []
        url = f"{self.base_url}/api/embed"

        async with httpx.AsyncClient(timeout=self.timeout_seconds) as client:
            for start in range(0, len(cleaned), self.batch_size):
                batch = cleaned[start : start + self.batch_size]
                try:
                    response = await client.post(
                        url,
                        json={"model": self.model, "input": batch},
                    )
                except httpx.ConnectError as exc:
                    raise EmbeddingError(
                        f"Cannot connect to local Ollama at {self.base_url}. "
                        "Make sure 'ollama serve' is running."
                    ) from exc
                except httpx.TimeoutException as exc:
                    raise EmbeddingError(
                        f"Ollama embedding request timed out after {self.timeout_seconds}s "
                        f"for model '{self.model}'."
                    ) from exc
                except httpx.HTTPError as exc:
                    raise EmbeddingError(f"Ollama embedding HTTP error: {exc}") from exc

                if response.status_code != 200:
                    detail = response.text.strip()
                    try:
                        detail = response.json().get("error", detail)
                    except ValueError:
                        pass
                    if response.status_code == 404 or "not found" in detail.lower():
                        raise EmbeddingError(
                            f"Embedding model '{self.model}' is not installed in Ollama. "
                            f"Run: ollama pull {self.model}"
                        )
                    raise EmbeddingError(
                        f"Ollama /api/embed failed (HTTP {response.status_code}): {detail}"
                    )

                payload = response.json()
                vectors = payload.get("embeddings")
                if not isinstance(vectors, list) or len(vectors) != len(batch):
                    raise EmbeddingError(
                        f"Invalid embedding response: expected {len(batch)} vectors, "
                        f"got {len(vectors) if isinstance(vectors, list) else type(vectors).__name__}."
                    )

                for vector in vectors:
                    if not isinstance(vector, list) or len(vector) == 0:
                        raise EmbeddingError("Ollama returned an empty embedding vector.")
                    dim = len(vector)
                    if self._expected_dim is None:
                        self._expected_dim = dim
                    elif dim != self._expected_dim:
                        raise EmbeddingError(
                            f"Embedding dimension changed from {self._expected_dim} to {dim} "
                            f"for model '{self.model}'."
                        )
                    all_vectors.append(vector)

        return all_vectors

    async def embed_query(self, question: str) -> list[float]:
        """Embed a single user question using the same local model."""
        if not question or not question.strip():
            raise EmbeddingError("Question cannot be empty.")
        vectors = await self.embed_texts([question])
        return vectors[0]
