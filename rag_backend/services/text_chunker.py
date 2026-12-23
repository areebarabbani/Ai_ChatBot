"""Sentence- and heading-aware text chunker with configurable token size & overlap."""

from __future__ import annotations

import re

from config import CHUNK_OVERLAP_TOKENS, CHUNK_SIZE_TOKENS
from models.document import DocumentChunk, PageExtraction

SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+(?=[A-Z0-9#|\-\"'])|\n{2,}")
HEADING_RE = re.compile(
    r"^(#{1,6}\s+.+|[A-Z][A-Za-z0-9\s\-&/:,()]{2,70}:?|\d+(?:\.\d+)*\.?\s+[A-Z][A-Za-z0-9\s\-&/:,()]{2,70})$"
)


def estimate_tokens(text: str) -> int:
    """Fast local token estimate (~4 characters per token for English text)."""
    stripped = text.strip()
    if not stripped:
        return 0
    return max(1, (len(stripped) + 3) // 4)


def _detect_heading(segment: str) -> str | None:
    """Detect a likely section heading at the start of a line/segment."""
    first_line = segment.strip().splitlines()[0].strip() if segment.strip() else ""
    if not first_line or len(first_line) > 85:
        return None
    if first_line.startswith("|"):
        return None
    if first_line.startswith("#"):
        return first_line.lstrip("#").strip()
    if HEADING_RE.match(first_line) and not first_line.endswith((".", "?", "!")):
        word_count = len(first_line.split())
        if 1 <= word_count <= 12:
            return first_line.rstrip(":").strip()
    return None


def _split_oversized_unit(unit: str, max_tokens: int) -> list[str]:
    """Split an unusually long single block (e.g., dense table or run-on line)."""
    if estimate_tokens(unit) <= max_tokens:
        return [unit]

    # Prefer splitting on newlines first (keeps table rows intact)
    lines = unit.splitlines()
    if len(lines) > 1:
        parts: list[str] = []
        buf: list[str] = []
        buf_tokens = 0
        for line in lines:
            lt = estimate_tokens(line)
            if buf and buf_tokens + lt > max_tokens:
                parts.append("\n".join(buf).strip())
                buf = [line]
                buf_tokens = lt
            else:
                buf.append(line)
                buf_tokens += lt
        if buf:
            parts.append("\n".join(buf).strip())
        # Recursively handle any single line that is still oversized
        final_parts: list[str] = []
        for p in parts:
            if estimate_tokens(p) <= max_tokens:
                final_parts.append(p)
            else:
                final_parts.extend(_split_by_words(p, max_tokens))
        return final_parts

    return _split_by_words(unit, max_tokens)


def _split_by_words(text: str, max_tokens: int) -> list[str]:
    words = text.split()
    if not words:
        return []
    max_words = max(20, int(max_tokens * 0.75))
    chunks: list[str] = []
    for i in range(0, len(words), max_words):
        segment = " ".join(words[i : i + max_words]).strip()
        if segment:
            chunks.append(segment)
    return chunks


def _tail_overlap(units: list[str], overlap_tokens: int) -> list[str]:
    """Select trailing units that fit within the configured overlap budget."""
    if overlap_tokens <= 0 or not units:
        return []
    selected: list[str] = []
    used = 0
    for unit in reversed(units):
        ut = estimate_tokens(unit)
        if selected and used + ut > overlap_tokens:
            break
        selected.insert(0, unit)
        used += ut
        if used >= overlap_tokens:
            break
    return selected


def chunk_pages(
    document_id: str,
    filename: str,
    pages: list[PageExtraction],
    chunk_size_tokens: int = CHUNK_SIZE_TOKENS,
    chunk_overlap_tokens: int = CHUNK_OVERLAP_TOKENS,
    embedding_model: str | None = None,
) -> list[DocumentChunk]:
    """Split extracted PDF pages into overlapping, page-traceable DocumentChunks."""
    chunk_size = max(100, int(chunk_size_tokens))
    overlap = max(0, min(int(chunk_overlap_tokens), chunk_size // 2))

    chunks: list[DocumentChunk] = []
    chunk_index = 0
    active_heading: str | None = None

    for page in pages:
        raw_text = (page.text or "").strip()
        if not raw_text:
            continue

        # Preserve table blocks and paragraphs while avoiding mid-sentence cuts
        raw_units = [u.strip() for u in SENTENCE_SPLIT_RE.split(raw_text) if u.strip()]
        units: list[str] = []
        for u in raw_units:
            units.extend(_split_oversized_unit(u, chunk_size))

        if not units:
            continue

        buf: list[str] = []
        buf_tokens = 0
        chunk_heading = active_heading

        for unit in units:
            detected = _detect_heading(unit)
            if detected:
                active_heading = detected
                if not buf:
                    chunk_heading = detected

            ut = estimate_tokens(unit)
            if buf and buf_tokens + ut > chunk_size:
                chunk_text = "\n\n".join(buf).strip()
                if chunk_text:
                    chunks.append(
                        DocumentChunk(
                            chunk_id=f"{document_id}_p{page.page_number}_c{chunk_index}",
                            document_id=document_id,
                            filename=filename,
                            page_number=page.page_number,
                            chunk_index=chunk_index,
                            text=chunk_text,
                            token_estimate=estimate_tokens(chunk_text),
                            heading=chunk_heading,
                            embedding_model=embedding_model,
                        )
                    )
                    chunk_index += 1

                # Carry sentence overlap into the next chunk on the same page
                overlap_units = _tail_overlap(buf, overlap)
                buf = [*overlap_units, unit]
                buf_tokens = sum(estimate_tokens(x) for x in buf)
                chunk_heading = active_heading
            else:
                buf.append(unit)
                buf_tokens += ut

        if buf:
            chunk_text = "\n\n".join(buf).strip()
            # Merge tiny trailing fragment onto previous chunk on the same page
            if (
                chunks
                and chunks[-1].page_number == page.page_number
                and estimate_tokens(chunk_text) < 40
                and chunks[-1].token_estimate + estimate_tokens(chunk_text) <= int(chunk_size * 1.25)
            ):
                merged = f"{chunks[-1].text}\n\n{chunk_text}"
                chunks[-1].text = merged
                chunks[-1].token_estimate = estimate_tokens(merged)
            elif chunk_text:
                chunks.append(
                    DocumentChunk(
                        chunk_id=f"{document_id}_p{page.page_number}_c{chunk_index}",
                        document_id=document_id,
                        filename=filename,
                        page_number=page.page_number,
                        chunk_index=chunk_index,
                        text=chunk_text,
                        token_estimate=estimate_tokens(chunk_text),
                        heading=chunk_heading,
                        embedding_model=embedding_model,
                    )
                )
                chunk_index += 1

    return chunks
