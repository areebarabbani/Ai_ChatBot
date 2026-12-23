"""Local RAG retrieval pipeline: embed question -> ChromaDB search -> filter."""

from __future__ import annotations

from typing import Callable

from config import DEFAULT_TOP_K
from models.document import RetrievedChunk
from services.embedding_service import OllamaEmbeddingService
from services.vector_store import ChromaVectorStore

# Optional future extension hooks for hybrid BM25/keyword fusion and reranking.
RerankerHook = Callable[[str, list[RetrievedChunk]], list[RetrievedChunk]]


class RetrievalService:
    """Retrieves relevant PDF chunks using the exact same local embedding model."""

    def __init__(
        self,
        embedding_service: OllamaEmbeddingService,
        vector_store: ChromaVectorStore,
        default_top_k: int = DEFAULT_TOP_K,
        reranker: RerankerHook | None = None,
    ) -> None:
        self.embedding_service = embedding_service
        self.vector_store = vector_store
        self.default_top_k = default_top_k
        self.reranker = reranker

    async def retrieve(
        self,
        question: str,
        top_k: int | None = None,
        document_ids: list[str] | None = None,
        min_similarity: float | None = None,
    ) -> list[RetrievedChunk]:
        """Embed the user question and retrieve ranked chunks from ChromaDB.

        NOTE: Cosine similarity scores are ranking signals only — they are NEVER
        proof of factual correctness. Avoid blind hard thresholds until tested
        against your actual PDFs.
        """
        k = top_k if top_k is not None else self.default_top_k
        query_vector = await self.embedding_service.embed_query(question)
        candidates = self.vector_store.query(
            query_embedding=query_vector,
            top_k=k,
            document_ids=document_ids,
        )

        # Optional relevance filter when explicitly requested by caller/config
        if min_similarity is not None:
            candidates = [c for c in candidates if c.similarity >= min_similarity]

        # Optional future reranking hook
        if self.reranker is not None and candidates:
            candidates = self.reranker(question, candidates)

        # Sort highest similarity first (lowest cosine distance first)
        candidates.sort(key=lambda c: c.similarity, reverse=True)
        return candidates[:k]
