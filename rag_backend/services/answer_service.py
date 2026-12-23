"""Grounded local answer generation using Ollama's /api/chat endpoint.

Strictly local: NEVER falls back to any external cloud AI provider.
"""

from __future__ import annotations

import json
from collections.abc import AsyncIterator

import httpx

from config import OLLAMA_BASE_URL, OLLAMA_CHAT_MODEL
from models.document import RetrievedChunk, SourceCitation

RAG_SYSTEM_PROMPT = """You are a document-based AI assistant.

Answer the user's question using only the retrieved document context.

Do not invent facts, figures, dates or explanations that are not supported by the provided context.

If the answer cannot be found in the retrieved context, clearly state that the information was not found in the uploaded document.

If multiple passages are needed, combine them carefully.

Mention the source document and relevant page number for factual answers.

If the retrieved context is insufficient or contradictory, explain the limitation instead of guessing."""


class LocalLLMError(RuntimeError):
    """Raised when local Ollama chat generation fails."""


def build_citations(chunks: list[RetrievedChunk]) -> list[SourceCitation]:
    citations: list[SourceCitation] = []
    for chunk in chunks:
        excerpt = chunk.text.replace("\n", " ").strip()
        if len(excerpt) > 260:
            excerpt = f"{excerpt[:260].rstrip()}…"
        citations.append(
            SourceCitation(
                chunk_id=chunk.chunk_id,
                document_id=chunk.document_id,
                filename=chunk.filename,
                page_number=chunk.page_number,
                chunk_index=chunk.chunk_index,
                heading=chunk.heading,
                similarity=chunk.similarity,
                distance=chunk.distance,
                excerpt=excerpt,
                text=chunk.text,
                token_estimate=chunk.token_estimate,
            )
        )
    return citations


def build_context_block(chunks: list[RetrievedChunk]) -> str:
    """Format retrieved chunks clearly with filename & page labels."""
    sections: list[str] = []
    for idx, chunk in enumerate(chunks, start=1):
        heading_part = f" | Section: {chunk.heading}" if chunk.heading else ""
        sections.append(
            f"[Source {idx}] File: {chunk.filename} | Page {chunk.page_number}{heading_part}\n"
            f"{chunk.text}"
        )
    return "\n\n---\n\n".join(sections)


def build_user_prompt(question: str, chunks: list[RetrievedChunk]) -> str:
    context = build_context_block(chunks)
    return (
        f"Retrieved document context:\n\n{context}\n\n"
        f"---\n\n"
        f"User question: {question}\n\n"
        f"Answer strictly using only the retrieved document context above. "
        f"Cite the filename and page number for factual claims."
    )


class LocalAnswerService:
    """Generates strictly grounded answers with local Ollama chat models."""

    def __init__(
        self,
        base_url: str = OLLAMA_BASE_URL,
        default_model: str = OLLAMA_CHAT_MODEL,
        timeout_seconds: float = 180.0,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.default_model = default_model
        self.timeout_seconds = timeout_seconds

    def _build_messages(
        self,
        question: str,
        chunks: list[RetrievedChunk],
        history: list[dict[str, str]] | None = None,
    ) -> list[dict[str, str]]:
        messages: list[dict[str, str]] = [
            {"role": "system", "content": RAG_SYSTEM_PROMPT},
        ]
        # Include short recent turn context if provided (kept concise for small local models)
        if history:
            for item in history[-4:]:
                role = item.get("role")
                content = (item.get("content") or "").strip()
                if role in ("user", "assistant") and content:
                    messages.append({"role": role, "content": content[:500]})
        messages.append({"role": "user", "content": build_user_prompt(question, chunks)})
        return messages

    async def generate_answer(
        self,
        question: str,
        chunks: list[RetrievedChunk],
        model: str | None = None,
        temperature: float = 0.1,
        max_tokens: int = 1024,
        history: list[dict[str, str]] | None = None,
    ) -> tuple[str, str]:
        """Generate a complete grounded answer from local Ollama."""
        target_model = (model or self.default_model).strip()
        messages = self._build_messages(question, chunks, history)

        try:
            async with httpx.AsyncClient(timeout=self.timeout_seconds) as client:
                response = await client.post(
                    f"{self.base_url}/api/chat",
                    json={
                        "model": target_model,
                        "stream": False,
                        "messages": messages,
                        "options": {
                            "temperature": temperature,
                            "num_predict": max_tokens,
                        },
                    },
                )
        except httpx.ConnectError as exc:
            raise LocalLLMError(
                f"Cannot reach local Ollama at {self.base_url}. "
                "Start Ollama with 'ollama serve' and try again."
            ) from exc
        except httpx.TimeoutException as exc:
            raise LocalLLMError(
                f"Local Ollama model '{target_model}' timed out after {self.timeout_seconds}s."
            ) from exc
        except httpx.HTTPError as exc:
            raise LocalLLMError(f"Local Ollama HTTP error: {exc}") from exc

        if response.status_code != 200:
            detail = response.text.strip()
            try:
                detail = response.json().get("error", detail)
            except ValueError:
                pass
            if response.status_code == 404 or "not found" in detail.lower():
                raise LocalLLMError(
                    f"Local chat model '{target_model}' is not installed in Ollama. "
                    f"Run: ollama pull {target_model}"
                )
            raise LocalLLMError(
                f"Ollama /api/chat failed (HTTP {response.status_code}): {detail}"
            )

        data = response.json()
        answer = (data.get("message") or {}).get("content", "").strip()
        return answer or "No answer was generated by the local model.", data.get("model", target_model)

    async def stream_answer(
        self,
        question: str,
        chunks: list[RetrievedChunk],
        model: str | None = None,
        temperature: float = 0.1,
        max_tokens: int = 1024,
        history: list[dict[str, str]] | None = None,
    ) -> AsyncIterator[str]:
        """Yield answer tokens live from local Ollama /api/chat."""
        target_model = (model or self.default_model).strip()
        messages = self._build_messages(question, chunks, history)

        try:
            async with httpx.AsyncClient(timeout=self.timeout_seconds) as client:
                async with client.stream(
                    "POST",
                    f"{self.base_url}/api/chat",
                    json={
                        "model": target_model,
                        "stream": True,
                        "messages": messages,
                        "options": {
                            "temperature": temperature,
                            "num_predict": max_tokens,
                        },
                    },
                ) as response:
                    if response.status_code != 200:
                        raw = await response.aread()
                        detail = raw.decode("utf-8", errors="ignore").strip()
                        try:
                            detail = json.loads(detail).get("error", detail)
                        except ValueError:
                            pass
                        if response.status_code == 404 or "not found" in detail.lower():
                            raise LocalLLMError(
                                f"Local chat model '{target_model}' is not installed in Ollama. "
                                f"Run: ollama pull {target_model}"
                            )
                        raise LocalLLMError(
                            f"Ollama /api/chat failed (HTTP {response.status_code}): {detail}"
                        )

                    async for line in response.aiter_lines():
                        if not line.strip():
                            continue
                        try:
                            chunk = json.loads(line)
                        except json.JSONDecodeError:
                            continue
                        if chunk.get("error"):
                            raise LocalLLMError(str(chunk["error"]))
                        delta = (chunk.get("message") or {}).get("content", "")
                        if delta:
                            yield delta
        except httpx.ConnectError as exc:
            raise LocalLLMError(
                f"Cannot reach local Ollama at {self.base_url}. "
                "Start Ollama with 'ollama serve' and try again."
            ) from exc
        except httpx.TimeoutException as exc:
            raise LocalLLMError(
                f"Local Ollama model '{target_model}' timed out after {self.timeout_seconds}s."
            ) from exc
        except httpx.HTTPError as exc:
            raise LocalLLMError(f"Local Ollama stream error: {exc}") from exc
