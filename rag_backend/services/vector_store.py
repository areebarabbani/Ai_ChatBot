"""Persistent local ChromaDB vector store with cosine distance & model lock."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import chromadb
from chromadb.config import Settings

from config import CHROMA_COLLECTION_NAME, CHROMA_DIR, OLLAMA_EMBED_MODEL
from models.document import DocumentChunk, RetrievedChunk
from services.text_chunker import estimate_tokens


class VectorStoreError(RuntimeError):
    """Raised on ChromaDB errors, dimension issues, or embedding model mismatch."""


class ChromaVectorStore:
    """Stores chunk texts, metadata, and embeddings persistently on local disk."""

    def __init__(
        self,
        persist_dir: Path = CHROMA_DIR,
        collection_name: str = CHROMA_COLLECTION_NAME,
        embedding_model: str = OLLAMA_EMBED_MODEL,
    ) -> None:
        self.persist_dir = Path(persist_dir)
        self.persist_dir.mkdir(parents=True, exist_ok=True)
        self.collection_name = collection_name
        self.embedding_model = embedding_model
        self._client: chromadb.PersistentClient | None = None
        self._collection: chromadb.Collection | None = None

    def _get_client(self) -> chromadb.PersistentClient:
        if self._client is None:
            self._client = chromadb.PersistentClient(
                path=str(self.persist_dir),
                settings=Settings(anonymized_telemetry=False),
            )
        return self._client

    def get_collection(self) -> chromadb.Collection:
        """Open or create the persistent cosine-space ChromaDB collection."""
        if self._collection is not None:
            return self._collection

        try:
            client = self._get_client()
            collection = client.get_or_create_collection(
                name=self.collection_name,
                metadata={
                    "hnsw:space": "cosine",
                    "embedding_model": self.embedding_model,
                },
            )
        except Exception as exc:
            raise VectorStoreError(
                f"Failed to open ChromaDB collection '{self.collection_name}' "
                f"at '{self.persist_dir}': {exc}"
            ) from exc

        meta = collection.metadata or {}
        stored_model = meta.get("embedding_model")
        if stored_model and stored_model != self.embedding_model:
            raise VectorStoreError(
                f"Embedding model mismatch! Collection '{self.collection_name}' "
                f"stores vectors from '{stored_model}', but current config uses "
                f"'{self.embedding_model}'. Never mix embeddings from different models."
            )
        space = meta.get("hnsw:space")
        if space and space != "cosine":
            raise VectorStoreError(
                f"Collection '{self.collection_name}' uses distance metric '{space}', "
                "expected 'cosine'. Delete and recreate the collection to switch."
            )

        self._collection = collection
        return collection

    def upsert_chunks(
        self,
        chunks: list[DocumentChunk],
        embeddings: list[list[float]],
    ) -> int:
        """Store chunk texts, metadata, and vectors persistently."""
        if len(chunks) != len(embeddings):
            raise VectorStoreError(
                f"Chunk count ({len(chunks)}) does not match embedding count ({len(embeddings)})."
            )
        if not chunks:
            return 0

        dims = {len(v) for v in embeddings}
        if len(dims) != 1 or 0 in dims:
            raise VectorStoreError(f"Invalid embedding dimensions: {dims}")

        collection = self.get_collection()

        ids = [c.chunk_id for c in chunks]
        documents = [c.text for c in chunks]
        metadatas: list[dict[str, Any]] = [
            {
                "chunk_id": c.chunk_id,
                "document_id": c.document_id,
                "filename": c.filename,
                "page_number": int(c.page_number),
                "chunk_index": int(c.chunk_index),
                "token_estimate": int(c.token_estimate),
                "heading": c.heading or "",
                "embedding_model": self.embedding_model,
            }
            for c in chunks
        ]

        try:
            collection.upsert(
                ids=ids,
                embeddings=embeddings,
                documents=documents,
                metadatas=metadatas,
            )
        except Exception as exc:
            raise VectorStoreError(f"ChromaDB upsert failed: {exc}") from exc

        return len(chunks)

    def query(
        self,
        query_embedding: list[float],
        top_k: int = 5,
        document_ids: list[str] | None = None,
    ) -> list[RetrievedChunk]:
        """Retrieve top-k similar chunks using cosine distance."""
        if not query_embedding:
            raise VectorStoreError("Query embedding cannot be empty.")

        collection = self.get_collection()
        total = collection.count()
        if total == 0:
            return []

        where_filter: dict[str, Any] | None = None
        clean_ids = [d.strip() for d in (document_ids or []) if d and d.strip()]
        if len(clean_ids) == 1:
            where_filter = {"document_id": clean_ids[0]}
        elif len(clean_ids) > 1:
            where_filter = {"document_id": {"$in": clean_ids}}

        n_results = max(1, min(top_k, total))
        try:
            result = collection.query(
                query_embeddings=[query_embedding],
                n_results=n_results,
                where=where_filter,
                include=["documents", "metadatas", "distances"],
            )
        except Exception as exc:
            raise VectorStoreError(f"ChromaDB query failed: {exc}") from exc

        docs = (result.get("documents") or [[]])[0]
        metas = (result.get("metadatas") or [[]])[0]
        distances = (result.get("distances") or [[]])[0]
        ids = (result.get("ids") or [[]])[0]

        items: list[RetrievedChunk] = []
        for chunk_id, text, meta, distance in zip(ids, docs, metas, distances):
            if not text or not isinstance(meta, dict):
                continue
            dist_val = float(distance)
            # Cosine distance in ChromaDB: 0.0 (identical) .. 2.0 (opposite)
            # Convert to cosine similarity in [-1.0, 1.0].
            sim_val = 1.0 - dist_val
            heading = str(meta.get("heading") or "").strip() or None
            items.append(
                RetrievedChunk(
                    chunk_id=str(meta.get("chunk_id") or chunk_id),
                    document_id=str(meta.get("document_id") or ""),
                    filename=str(meta.get("filename") or "Unknown PDF"),
                    page_number=int(meta.get("page_number") or 1),
                    chunk_index=int(meta.get("chunk_index") or 0),
                    text=text,
                    heading=heading,
                    embedding_model=str(meta.get("embedding_model") or self.embedding_model),
                    distance=round(dist_val, 5),
                    similarity=round(sim_val, 5),
                    token_estimate=int(meta.get("token_estimate") or estimate_tokens(text)),
                )
            )
        return items

    def delete_document(self, document_id: str) -> int:
        """Delete all stored chunks/vectors belonging to a document_id."""
        collection = self.get_collection()
        try:
            existing = collection.get(where={"document_id": document_id}, include=[])
            ids = existing.get("ids") or []
            if ids:
                collection.delete(ids=ids)
            return len(ids)
        except Exception as exc:
            raise VectorStoreError(
                f"Failed to delete vectors for document '{document_id}': {exc}"
            ) from exc

    def count_document_chunks(self, document_id: str) -> int:
        """Return the number of stored chunks for a single document."""
        collection = self.get_collection()
        existing = collection.get(where={"document_id": document_id}, include=[])
        return len(existing.get("ids") or [])

    def get_document_chunks(self, document_id: str, limit: int = 100) -> list[dict[str, Any]]:
        """Return stored chunks (sorted by page and chunk index) for inspection."""
        collection = self.get_collection()
        existing = collection.get(
            where={"document_id": document_id},
            include=["documents", "metadatas"],
        )
        ids = existing.get("ids") or []
        docs = existing.get("documents") or []
        metas = existing.get("metadatas") or []

        rows = []
        for cid, text, meta in zip(ids, docs, metas):
            if not isinstance(meta, dict):
                continue
            rows.append(
                {
                    "chunk_id": cid,
                    "page_number": int(meta.get("page_number") or 1),
                    "chunk_index": int(meta.get("chunk_index") or 0),
                    "heading": str(meta.get("heading") or "") or None,
                    "token_estimate": int(meta.get("token_estimate") or estimate_tokens(text or "")),
                    "embedding_model": str(meta.get("embedding_model") or self.embedding_model),
                    "text": text or "",
                }
            )
        rows.sort(key=lambda r: (r["page_number"], r["chunk_index"]))
        return rows[:limit]

    def stats(self) -> dict[str, Any]:
        """Return persistent collection health and count metadata."""
        collection = self.get_collection()
        meta = collection.metadata or {}
        return {
            "collection_name": self.collection_name,
            "persist_dir": str(self.persist_dir),
            "distance_space": meta.get("hnsw:space", "unknown"),
            "embedding_model": meta.get("embedding_model", self.embedding_model),
            "total_chunks": collection.count(),
        }
