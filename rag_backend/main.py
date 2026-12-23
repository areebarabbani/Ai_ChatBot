"""FastAPI backend for fully local PDF-based RAG.

All PDF extraction, chunking, embedding, vector storage, retrieval, and chat
generation stay 100% on the user's computer (PyMuPDF + ChromaDB + local Ollama).
"""

from __future__ import annotations

import json
import uuid
from pathlib import Path

import httpx
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse

from config import (
    CHUNK_OVERLAP_TOKENS,
    CHUNK_SIZE_TOKENS,
    DOCUMENTS_DIR,
    MAX_PDF_SIZE_BYTES,
    MAX_PDF_SIZE_MB,
    OLLAMA_BASE_URL,
    OLLAMA_CHAT_MODEL,
    OLLAMA_EMBED_MODEL,
)
from models.document import (
    DocumentRecord,
    ProcessRequest,
    RAGQueryRequest,
    RAGQueryResponse,
    UploadResponse,
)
from services.answer_service import LocalAnswerService, LocalLLMError, build_citations
from services.document_registry import DocumentRegistry, compute_sha256, sanitize_filename
from services.embedding_service import EmbeddingError, OllamaEmbeddingService
from services.pdf_extractor import PDFExtractionError, extract_pdf_pages
from services.retrieval_service import RetrievalService
from services.text_chunker import chunk_pages
from services.vector_store import ChromaVectorStore, VectorStoreError

app = FastAPI(
    title="NovaChat Local PDF RAG Backend",
    version="1.0.0",
    description="100% local PDF extraction, chunking, Ollama embeddings, ChromaDB storage, and grounded answers.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

registry = DocumentRegistry()
embedding_service = OllamaEmbeddingService()
vector_store = ChromaVectorStore(embedding_model=OLLAMA_EMBED_MODEL)
retrieval_service = RetrievalService(
    embedding_service=embedding_service,
    vector_store=vector_store,
)
answer_service = LocalAnswerService()


async def _list_ollama_models() -> tuple[bool, list[str], str | None]:
    try:
        async with httpx.AsyncClient(timeout=4.0) as client:
            res = await client.get(f"{OLLAMA_BASE_URL}/api/tags")
            res.raise_for_status()
            data = res.json()
            names = [m.get("name", "") for m in data.get("models", []) if m.get("name")]
            return True, names, None
    except Exception as exc:
        return False, [], str(exc)


async def process_document_record(
    record: DocumentRecord,
    chunk_size_tokens: int | None = None,
    chunk_overlap_tokens: int | None = None,
    enable_ocr: bool = False,
) -> DocumentRecord:
    """Run Extract -> Chunk -> Batch Embed -> ChromaDB Upsert for a document."""
    chunk_size = chunk_size_tokens or CHUNK_SIZE_TOKENS
    chunk_overlap = (
        chunk_overlap_tokens if chunk_overlap_tokens is not None else CHUNK_OVERLAP_TOKENS
    )

    record.status = "processing"
    record.error_message = None
    record.warning_message = None
    record.chunk_size_tokens = chunk_size
    record.chunk_overlap_tokens = chunk_overlap
    registry.upsert(record)

    try:
        pages = extract_pdf_pages(Path(record.stored_path), enable_ocr=enable_ocr)
        record.page_count = len(pages)
        record.empty_pages = [p.page_number for p in pages if p.is_empty and not p.is_likely_scanned]
        record.scanned_pages = [p.page_number for p in pages if p.is_likely_scanned]

        chunks = chunk_pages(
            document_id=record.document_id,
            filename=record.filename,
            pages=pages,
            chunk_size_tokens=chunk_size,
            chunk_overlap_tokens=chunk_overlap,
            embedding_model=OLLAMA_EMBED_MODEL,
        )

        if not chunks:
            if record.scanned_pages:
                record.status = "needs_ocr"
                record.warning_message = (
                    f"No selectable text found. Pages {record.scanned_pages} appear to be "
                    "scanned images. Enable OCR or install Tesseract/Docling to extract them."
                )
            else:
                record.status = "failed"
                record.error_message = "The PDF contains no readable text."
            record.chunk_count = 0
            record.estimated_tokens = 0
            return registry.upsert(record)

        embeddings = await embedding_service.embed_texts([c.text for c in chunks])

        # Remove any previous vectors for this document before re-indexing
        vector_store.delete_document(record.document_id)
        vector_store.upsert_chunks(chunks, embeddings)

        record.status = "ready"
        record.chunk_count = len(chunks)
        record.estimated_tokens = sum(c.token_estimate for c in chunks)
        record.embedding_model = OLLAMA_EMBED_MODEL

        warnings: list[str] = []
        if record.scanned_pages:
            warnings.append(
                f"Pages {record.scanned_pages} look scanned (image-only) and were skipped (OCR hook ready)."
            )
        if record.empty_pages:
            warnings.append(f"Empty pages detected: {record.empty_pages}.")
        if warnings:
            record.warning_message = " ".join(warnings)

        return registry.upsert(record)
    except (PDFExtractionError, EmbeddingError, VectorStoreError) as exc:
        record.status = "failed"
        record.error_message = str(exc)
        return registry.upsert(record)
    except Exception as exc:
        record.status = "failed"
        record.error_message = f"Unexpected processing error: {exc}"
        return registry.upsert(record)


@app.get("/health")
async def health() -> dict:
    ollama_ok, ollama_models, ollama_error = await _list_ollama_models()
    embed_ready = any(
        m == OLLAMA_EMBED_MODEL or m.split(":")[0] == OLLAMA_EMBED_MODEL
        for m in ollama_models
    )
    chat_ready = any(
        m == OLLAMA_CHAT_MODEL or m.split(":")[0] == OLLAMA_CHAT_MODEL
        for m in ollama_models
    )
    try:
        store_stats = vector_store.stats()
        chroma_ok = True
        chroma_error = None
    except Exception as exc:
        store_stats = {}
        chroma_ok = False
        chroma_error = str(exc)

    return {
        "status": "ok" if (ollama_ok and chroma_ok) else "degraded",
        "local_only": True,
        "ollama": {
            "reachable": ollama_ok,
            "base_url": OLLAMA_BASE_URL,
            "models": ollama_models,
            "embed_model": OLLAMA_EMBED_MODEL,
            "embed_model_ready": embed_ready,
            "chat_model": OLLAMA_CHAT_MODEL,
            "chat_model_ready": chat_ready,
            "error": ollama_error,
        },
        "chromadb": {
            "ok": chroma_ok,
            "error": chroma_error,
            **store_stats,
        },
        "documents_count": len(registry.list_documents()),
        "defaults": {
            "chunk_size_tokens": CHUNK_SIZE_TOKENS,
            "chunk_overlap_tokens": CHUNK_OVERLAP_TOKENS,
            "max_pdf_size_mb": MAX_PDF_SIZE_MB,
        },
    }


@app.post("/documents/upload", response_model=UploadResponse)
async def upload_document(
    file: UploadFile = File(...),
    auto_process: bool = Form(default=True),
    chunk_size_tokens: int | None = Form(default=None),
    chunk_overlap_tokens: int | None = Form(default=None),
    enable_ocr: bool = Form(default=False),
) -> UploadResponse:
    original_name = file.filename or "document.pdf"
    if not original_name.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only .pdf files are accepted.")

    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Uploaded PDF file is empty.")
    if len(raw_bytes) > MAX_PDF_SIZE_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"PDF exceeds the {MAX_PDF_SIZE_MB} MB limit.",
        )
    if not raw_bytes.startswith(b"%PDF"):
        raise HTTPException(
            status_code=400,
            detail="File content does not look like a valid PDF document.",
        )

    file_hash = compute_sha256(raw_bytes)
    existing = registry.find_by_hash(file_hash)
    if existing:
        return UploadResponse(
            document=existing,
            duplicate=True,
            message=f"'{existing.filename}' is already in your Knowledge Base (duplicate skipped).",
        )

    doc_id = f"doc_{uuid.uuid4().hex[:10]}"
    safe_name = sanitize_filename(original_name)
    stored_path = DOCUMENTS_DIR / f"{doc_id}_{safe_name}"
    stored_path.parent.mkdir(parents=True, exist_ok=True)
    stored_path.write_bytes(raw_bytes)

    record = DocumentRecord(
        document_id=doc_id,
        filename=safe_name,
        stored_path=str(stored_path),
        file_hash=file_hash,
        file_size_bytes=len(raw_bytes),
        status="pending",
    )
    registry.upsert(record)

    if auto_process:
        record = await process_document_record(
            record,
            chunk_size_tokens=chunk_size_tokens,
            chunk_overlap_tokens=chunk_overlap_tokens,
            enable_ocr=enable_ocr,
        )

    return UploadResponse(
        document=record,
        duplicate=False,
        message=(
            f"Indexed '{record.filename}' ({record.chunk_count} chunks across {record.page_count} pages)."
            if record.status == "ready"
            else (record.warning_message or record.error_message or f"Uploaded '{record.filename}'.")
        ),
    )


@app.get("/documents")
async def list_documents() -> dict:
    docs = registry.list_documents()
    return {
        "documents": [d.model_dump() for d in docs],
        "count": len(docs),
    }


@app.get("/documents/{document_id}")
async def get_document(document_id: str, include_chunks: bool = False) -> dict:
    record = registry.get(document_id)
    if not record:
        raise HTTPException(status_code=404, detail="Document not found.")
    payload = record.model_dump()
    if include_chunks:
        try:
            payload["chunks"] = vector_store.get_document_chunks(document_id, limit=200)
        except VectorStoreError as exc:
            raise HTTPException(status_code=500, detail=str(exc)) from exc
    return payload


@app.get("/documents/{document_id}/file")
async def download_document_file(document_id: str):
    record = registry.get(document_id)
    if not record:
        raise HTTPException(status_code=404, detail="Document not found.")
    path = Path(record.stored_path)
    if not path.exists():
        raise HTTPException(status_code=404, detail="Stored PDF file is missing on disk.")
    return FileResponse(
        path=str(path),
        media_type="application/pdf",
        filename=record.filename,
        headers={"Content-Disposition": f'inline; filename="{record.filename}"'},
    )


@app.post("/documents/{document_id}/process", response_model=DocumentRecord)
async def reprocess_document(
    document_id: str,
    body: ProcessRequest | None = None,
) -> DocumentRecord:
    record = registry.get(document_id)
    if not record:
        raise HTTPException(status_code=404, detail="Document not found.")
    req = body or ProcessRequest()
    return await process_document_record(
        record,
        chunk_size_tokens=req.chunk_size_tokens,
        chunk_overlap_tokens=req.chunk_overlap_tokens,
        enable_ocr=req.enable_ocr,
    )


@app.delete("/documents/{document_id}")
async def delete_document(document_id: str) -> dict:
    record = registry.get(document_id)
    if not record:
        raise HTTPException(status_code=404, detail="Document not found.")

    try:
        deleted_chunks = vector_store.delete_document(document_id)
    except VectorStoreError as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc

    registry.delete(document_id)
    return {
        "deleted": True,
        "document_id": document_id,
        "filename": record.filename,
        "deleted_chunks": deleted_chunks,
    }


@app.post("/rag/query")
async def rag_query(body: RAGQueryRequest):
    question = body.question.strip()
    if not question:
        raise HTTPException(status_code=400, detail="Question cannot be empty.")

    chat_model = (body.chat_model or OLLAMA_CHAT_MODEL).strip()

    try:
        chunks = await retrieval_service.retrieve(
            question=question,
            top_k=body.top_k,
            document_ids=body.document_ids,
            min_similarity=body.min_similarity,
        )
    except (EmbeddingError, VectorStoreError) as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    citations = build_citations(chunks)
    context_tokens = sum(c.token_estimate for c in chunks)
    steps = [
        {
            "id": "rag-embed",
            "kind": "thought",
            "text": f"Embedded question locally using {OLLAMA_EMBED_MODEL}.",
        },
        {
            "id": "rag-search",
            "kind": "search",
            "text": (
                f"Searched selected document(s) in ChromaDB"
                if body.document_ids
                else "Searched full Knowledge Base in ChromaDB"
            ),
        },
        {
            "id": "rag-read",
            "kind": "read",
            "text": (
                f"Retrieved {len(chunks)} relevant passages (~{context_tokens} tokens)"
                if chunks
                else "No matching passages found in Knowledge Base"
            ),
        },
    ]

    # Never fabricate answers when no documents/chunks match
    if not chunks:
        no_context_answer = (
            "I could not find any relevant passages in the uploaded documents to answer "
            "your question. Please upload and process a PDF in the Knowledge Base, or "
            "rephrase your question with terms from your document."
        )
        if body.stream:
            async def empty_stream():
                yield f"data: {json.dumps({'type': 'meta', 'chat_model': chat_model, 'embedding_model': OLLAMA_EMBED_MODEL, 'citations': [], 'context_tokens': 0, 'steps': steps, 'insufficient_context': True})}\n\n"
                yield f"data: {json.dumps({'type': 'content', 'delta': no_context_answer})}\n\n"
                yield f"data: {json.dumps({'type': 'done'})}\n\n"

            return StreamingResponse(empty_stream(), media_type="text/event-stream")

        return RAGQueryResponse(
            answer=no_context_answer,
            citations=[],
            chat_model=chat_model,
            embedding_model=OLLAMA_EMBED_MODEL,
            retrieved_count=0,
            context_tokens=0,
            insufficient_context=True,
            steps=steps,
        )

    if body.stream:
        async def event_stream():
            yield f"data: {json.dumps({'type': 'meta', 'chat_model': chat_model, 'embedding_model': OLLAMA_EMBED_MODEL, 'citations': [c.model_dump() for c in citations], 'context_tokens': context_tokens, 'steps': steps, 'insufficient_context': False})}\n\n"
            try:
                async for delta in answer_service.stream_answer(
                    question=question,
                    chunks=chunks,
                    model=chat_model,
                    temperature=body.temperature,
                    max_tokens=body.max_tokens,
                    history=body.history,
                ):
                    yield f"data: {json.dumps({'type': 'content', 'delta': delta})}\n\n"
            except LocalLLMError as exc:
                yield f"data: {json.dumps({'type': 'error', 'message': str(exc)})}\n\n"
            yield f"data: {json.dumps({'type': 'done'})}\n\n"

        return StreamingResponse(
            event_stream(),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache, no-transform",
                "Connection": "keep-alive",
            },
        )

    try:
        answer_text, used_model = await answer_service.generate_answer(
            question=question,
            chunks=chunks,
            model=chat_model,
            temperature=body.temperature,
            max_tokens=body.max_tokens,
            history=body.history,
        )
    except LocalLLMError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    return RAGQueryResponse(
        answer=answer_text,
        citations=citations,
        chat_model=used_model,
        embedding_model=OLLAMA_EMBED_MODEL,
        retrieved_count=len(chunks),
        context_tokens=context_tokens,
        insufficient_context=False,
        steps=steps,
    )
