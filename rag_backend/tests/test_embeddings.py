"""Phase 3 verification script: test batched local Ollama embeddings."""

from __future__ import annotations

import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from services.embedding_service import EmbeddingError, OllamaEmbeddingService, cosine_similarity


async def main() -> None:
    svc = OllamaEmbeddingService()

    print("1. Checking Ollama model availability...")
    available = await svc.check_model_available()
    print(f"   Model '{svc.model}' available: {available}")
    assert available, f"Expected model '{svc.model}' to be installed."

    print("2. Generating batched embeddings (3 texts)...")
    texts = [
        "Retrieval-Augmented Generation searches PDF chunks using vector embeddings.",
        "ChromaDB stores document embeddings locally for semantic similarity search.",
        "How to bake a chocolate cake with butter, flour, and sugar.",
    ]
    vectors = await svc.embed_texts(texts)
    dims = {len(v) for v in vectors}
    print(f"   Vectors generated: {len(vectors)}")
    print(f"   Unique dimensions: {dims}")
    assert len(vectors) == 3
    assert len(dims) == 1, f"Inconsistent vector dimensions: {dims}"

    print("3. Testing query embedding & semantic cosine similarity...")
    query_vec = await svc.embed_query("How does vector search help answer questions about PDFs?")
    assert len(query_vec) == len(vectors[0]), "Query and document dimensions must match."

    scores = [cosine_similarity(query_vec, v) for v in vectors]
    for idx, (text, score) in enumerate(zip(texts, scores)):
        print(f"   Doc {idx + 1}: score={score:.4f} | {text[:60]}...")
    assert scores[0] > scores[2] and scores[1] > scores[2], (
        "RAG documents should score higher than the unrelated cake sentence!"
    )

    print("4. Testing error handling for a missing model...")
    bad_svc = OllamaEmbeddingService(model="nonexistent-model-xyz")
    try:
        await bad_svc.embed_query("test")
    except EmbeddingError as exc:
        print(f"   Caught expected EmbeddingError: {exc}")
    else:
        raise AssertionError("Expected EmbeddingError for missing model.")

    print("5. Verifying empty text rejection...")
    try:
        await svc.embed_query("   ")
    except EmbeddingError as exc:
        print(f"   Caught expected EmbeddingError: {exc}")
    else:
        raise AssertionError("Expected EmbeddingError for empty text.")

    print("\nALL PHASE 3 EMBEDDING CHECKS PASSED!")


if __name__ == "__main__":
    asyncio.run(main())
