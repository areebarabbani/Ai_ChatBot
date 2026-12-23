"""Pydantic models for the local PDF RAG backend."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Literal

from pydantic import BaseModel, Field

DocumentStatus = Literal["pending", "processing", "ready", "needs_ocr", "failed"]


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class PageExtraction(BaseModel):
    page_number: int = Field(..., ge=1)
    text: str
    char_count: int
    image_count: int = 0
    is_empty: bool = False
    is_likely_scanned: bool = False
    has_tables: bool = False
    ocr_applied: bool = False


class DocumentRecord(BaseModel):
    document_id: str
    filename: str
    stored_path: str
    file_hash: str
    file_size_bytes: int
    status: DocumentStatus = "pending"
    error_message: str | None = None
    warning_message: str | None = None
    page_count: int = 0
    empty_pages: list[int] = Field(default_factory=list)
    scanned_pages: list[int] = Field(default_factory=list)
    chunk_count: int = 0
    estimated_tokens: int = 0
    embedding_model: str | None = None
    chunk_size_tokens: int | None = None
    chunk_overlap_tokens: int | None = None
    created_at: str = Field(default_factory=utc_now_iso)
    updated_at: str = Field(default_factory=utc_now_iso)


class DocumentChunk(BaseModel):
    chunk_id: str
    document_id: str
    filename: str
    page_number: int
    chunk_index: int
    text: str
    token_estimate: int
    heading: str | None = None
    embedding_model: str | None = None


class RetrievedChunk(BaseModel):
    chunk_id: str
    document_id: str
    filename: str
    page_number: int
    chunk_index: int
    text: str
    heading: str | None = None
    embedding_model: str
    distance: float
    similarity: float
    token_estimate: int = 0


class UploadResponse(BaseModel):
    document: DocumentRecord
    duplicate: bool = False
    message: str


class ProcessRequest(BaseModel):
    chunk_size_tokens: int | None = Field(default=None, ge=100, le=2000)
    chunk_overlap_tokens: int | None = Field(default=None, ge=0, le=500)
    enable_ocr: bool = False


class RAGQueryRequest(BaseModel):
    question: str = Field(..., min_length=1)
    top_k: int = Field(default=5, ge=1, le=20)
    document_ids: list[str] | None = None
    chat_model: str | None = None
    min_similarity: float | None = Field(default=None, ge=-1.0, le=1.0)
    temperature: float = Field(default=0.1, ge=0.0, le=1.5)
    max_tokens: int = Field(default=1024, ge=64, le=4096)
    stream: bool = False
    history: list[dict[str, str]] = Field(default_factory=list)


class SourceCitation(BaseModel):
    chunk_id: str
    document_id: str
    filename: str
    page_number: int
    chunk_index: int
    heading: str | None = None
    similarity: float
    distance: float
    excerpt: str
    text: str
    token_estimate: int


class RAGQueryResponse(BaseModel):
    answer: str
    citations: list[SourceCitation]
    chat_model: str
    embedding_model: str
    retrieved_count: int
    context_tokens: int
    insufficient_context: bool = False
    steps: list[dict[str, str]] = Field(default_factory=list)
