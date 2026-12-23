"""Persistent JSON metadata registry for uploaded Knowledge Base PDFs."""

from __future__ import annotations

import hashlib
import json
import re
from pathlib import Path

from config import DOCUMENTS_DIR, METADATA_FILE
from models.document import DocumentRecord, utc_now_iso

SAFE_NAME_RE = re.compile(r"[^A-Za-z0-9._-]+")


def compute_sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def sanitize_filename(filename: str) -> str:
    """Produce a safe basename without path traversal characters."""
    base = Path(filename).name.strip() or "document.pdf"
    cleaned = SAFE_NAME_RE.sub("_", base).strip("._")
    if not cleaned:
        cleaned = "document.pdf"
    if not cleaned.lower().endswith(".pdf"):
        cleaned = f"{cleaned}.pdf"
    return cleaned[:120]


class DocumentRegistry:
    """Stores document metadata records on local disk (rag_backend/storage/documents.json)."""

    def __init__(
        self,
        metadata_file: Path = METADATA_FILE,
        documents_dir: Path = DOCUMENTS_DIR,
    ) -> None:
        self.metadata_file = Path(metadata_file)
        self.documents_dir = Path(documents_dir)
        self.metadata_file.parent.mkdir(parents=True, exist_ok=True)
        self.documents_dir.mkdir(parents=True, exist_ok=True)

    def _load_all(self) -> list[dict]:
        if not self.metadata_file.exists():
            return []
        try:
            raw = self.metadata_file.read_text(encoding="utf-8")
            parsed = json.loads(raw)
            return parsed if isinstance(parsed, list) else []
        except (OSError, json.JSONDecodeError):
            return []

    def _save_all(self, records: list[DocumentRecord]) -> None:
        self.metadata_file.parent.mkdir(parents=True, exist_ok=True)
        payload = [r.model_dump() for r in records]
        tmp_path = self.metadata_file.with_suffix(".tmp")
        tmp_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
        tmp_path.replace(self.metadata_file)

    def list_documents(self) -> list[DocumentRecord]:
        records = [DocumentRecord(**item) for item in self._load_all()]
        records.sort(key=lambda r: r.created_at, reverse=True)
        return records

    def get(self, document_id: str) -> DocumentRecord | None:
        for record in self.list_documents():
            if record.document_id == document_id:
                return record
        return None

    def find_by_hash(self, file_hash: str) -> DocumentRecord | None:
        for record in self.list_documents():
            if record.file_hash == file_hash:
                return record
        return None

    def upsert(self, record: DocumentRecord) -> DocumentRecord:
        record.updated_at = utc_now_iso()
        records = [r for r in self.list_documents() if r.document_id != record.document_id]
        records.insert(0, record)
        self._save_all(records)
        return record

    def delete(self, document_id: str) -> DocumentRecord | None:
        records = self.list_documents()
        removed = next((r for r in records if r.document_id == document_id), None)
        if not removed:
            return None
        remaining = [r for r in records if r.document_id != document_id]
        self._save_all(remaining)
        stored = Path(removed.stored_path)
        if stored.exists() and stored.resolve().parent == self.documents_dir.resolve():
            try:
                stored.unlink()
            except OSError:
                pass
        return removed
