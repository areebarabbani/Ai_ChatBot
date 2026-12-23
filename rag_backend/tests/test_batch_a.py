"""Batch A end-to-end verification: upload -> extract -> chunk -> embed -> store -> query -> persist -> delete."""

from __future__ import annotations

import asyncio
import sys
import tempfile
from pathlib import Path

import pymupdf
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import main as rag_main
from config import CHROMA_COLLECTION_NAME, CHROMA_DIR, OLLAMA_EMBED_MODEL
from services.vector_store import ChromaVectorStore, VectorStoreError


def make_test_pdf(path: Path) -> None:
    doc = pymupdf.open()
    p1 = doc.new_page()
    p1.insert_text(
        (50, 72),
        "Project Aurora Overview\n\n"
        "Project Aurora is a local research platform launched in March 2026.\n"
        "Its primary coordinator is Dr. Maya Lin in Pune.\n"
        "The annual maintenance budget is exactly 42,500 USD.",
    )
    p2 = doc.new_page()
    p2.insert_text(
        (50, 72),
        "Deployment Guidelines\n\n"
        "All backups are written to encrypted local SSD storage every Sunday at 02:00 AM.\n"
        "External cloud storage is strictly prohibited for archival datasets.",
    )
    doc.save(str(path))
    doc.close()


def main() -> None:
    print("1. Testing ChromaDB model-mismatch guard & cosine metric...")
    stats = rag_main.vector_store.stats()
    assert stats["distance_space"] == "cosine", f"Expected cosine, got {stats}"
    bad_store = ChromaVectorStore(
        persist_dir=CHROMA_DIR,
        collection_name=CHROMA_COLLECTION_NAME,
        embedding_model="different-embed-model",
    )
    try:
        bad_store.get_collection()
    except VectorStoreError as exc:
        print(f"   Caught expected model mismatch: {exc}")
    else:
        raise AssertionError("Expected VectorStoreError on mismatched embedding model.")

    client = TestClient(rag_main.app)

    print("2. Checking /health...")
    health = client.get("/health")
    assert health.status_code == 200, health.text
    h = health.json()
    print(f"   status={h['status']} ollama={h['ollama']['reachable']} embed_ready={h['ollama']['embed_model_ready']} chat_ready={h['ollama']['chat_model_ready']}")
    assert h["ollama"]["reachable"] and h["ollama"]["embed_model_ready"] and h["ollama"]["chat_model_ready"]

    with tempfile.TemporaryDirectory() as tmp:
        pdf_path = Path(tmp) / "aurora_test.pdf"
        make_test_pdf(pdf_path)

        print("3. Uploading & indexing test PDF...")
        with pdf_path.open("rb") as f:
            up = client.post(
                "/documents/upload",
                files={"file": ("aurora_test.pdf", f, "application/pdf")},
                data={"auto_process": "true"},
            )
        assert up.status_code == 200, up.text
        doc = up.json()["document"]
        doc_id = doc["document_id"]
        print(f"   document_id={doc_id} status={doc['status']} pages={doc['page_count']} chunks={doc['chunk_count']}")
        assert doc["status"] == "ready" and doc["page_count"] == 2 and doc["chunk_count"] >= 2

        print("4. Verifying duplicate detection...")
        with pdf_path.open("rb") as f:
            dup = client.post(
                "/documents/upload",
                files={"file": ("aurora_test.pdf", f, "application/pdf")},
            )
        assert dup.status_code == 200 and dup.json()["duplicate"] is True
        print(f"   Duplicate skipped: {dup.json()['message']}")

        print("5. Querying indexed PDF locally (qwen2.5:1.5b)...")
        q = client.post(
            "/rag/query",
            json={
                "question": "What is the annual maintenance budget for Project Aurora?",
                "top_k": 3,
                "document_ids": [doc_id],
            },
        )
        assert q.status_code == 200, q.text
        ans = q.json()
        print(f"   citations={[(c['filename'], c['page_number'], c['similarity']) for c in ans['citations']]}")
        print(f"   answer={ans['answer']}")
        assert "42,500" in ans["answer"] or "42500" in ans["answer"]

        print("6. Verifying persistence via fresh ChromaVectorStore instance...")
        reopened = ChromaVectorStore(
            persist_dir=CHROMA_DIR,
            collection_name=CHROMA_COLLECTION_NAME,
            embedding_model=OLLAMA_EMBED_MODEL,
        )
        persisted_count = reopened.count_document_chunks(doc_id)
        print(f"   Persisted chunks after reopen: {persisted_count}")
        assert persisted_count == doc["chunk_count"]

        print("7. Deleting test document & verifying vector cleanup...")
        dele = client.delete(f"/documents/{doc_id}")
        assert dele.status_code == 200, dele.text
        print(f"   Deleted chunks: {dele.json()['deleted_chunks']}")
        assert reopened.count_document_chunks(doc_id) == 0

    print("\nALL BATCH A BACKEND CHECKS PASSED!")


if __name__ == "__main__":
    main()
