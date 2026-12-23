"""Central configuration for the local PDF RAG backend."""

from __future__ import annotations

import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
STORAGE_DIR = Path(os.getenv("RAG_STORAGE_DIR", BASE_DIR / "storage"))
DOCUMENTS_DIR = STORAGE_DIR / "documents"
CHROMA_DIR = STORAGE_DIR / "chroma"
METADATA_FILE = STORAGE_DIR / "documents.json"

OLLAMA_BASE_URL = os.getenv("OLLAMA_BASE_URL", "http://127.0.0.1:11434").rstrip("/")
OLLAMA_EMBED_MODEL = os.getenv("OLLAMA_EMBED_MODEL", "nomic-embed-text")
OLLAMA_CHAT_MODEL = os.getenv("OLLAMA_CHAT_MODEL", "qwen2.5:1.5b")

EMBED_BATCH_SIZE = int(os.getenv("RAG_EMBED_BATCH_SIZE", "16"))
EMBED_TIMEOUT_SECONDS = float(os.getenv("RAG_EMBED_TIMEOUT_SECONDS", "120"))

CHUNK_SIZE_TOKENS = int(os.getenv("RAG_CHUNK_SIZE_TOKENS", "500"))
CHUNK_OVERLAP_TOKENS = int(os.getenv("RAG_CHUNK_OVERLAP_TOKENS", "75"))
DEFAULT_TOP_K = int(os.getenv("RAG_TOP_K", "5"))
MAX_PDF_SIZE_MB = int(os.getenv("RAG_MAX_PDF_SIZE_MB", "25"))
MAX_PDF_SIZE_BYTES = MAX_PDF_SIZE_MB * 1024 * 1024

CHROMA_COLLECTION_NAME = os.getenv("RAG_CHROMA_COLLECTION", "pdf_knowledge_base")
