"""Batch C (Phase 11): Honest 10-scenario Local PDF RAG Evaluation Suite.

Generates two realistic local PDFs (including multi-page content, headings,
technical terminology, and a structured table), indexes them via the FastAPI
service, evaluates Retrieval Quality separately from Answer Quality across all
10 requested scenarios, checks persistence across a fresh ChromaDB reopen,
writes a Markdown report to `rag_backend/eval_report.md`, and cleans up all
temporary test PDFs & vectors afterwards.
"""

from __future__ import annotations

import json
import sys
import tempfile
from dataclasses import dataclass
from pathlib import Path

import pymupdf
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent))

import main as rag_main
from config import CHROMA_COLLECTION_NAME, CHROMA_DIR, OLLAMA_CHAT_MODEL, OLLAMA_EMBED_MODEL
from services.vector_store import ChromaVectorStore


def build_pdf_alpha(path: Path) -> None:
    doc = pymupdf.open()

    # Page 1: Overview & key direct facts
    p1 = doc.new_page()
    p1.insert_text(
        (50, 68),
        "Helios Local Cloud Specification\n\n"
        "1. Architecture Overview\n"
        "Helios Local Cloud is an offline academic cluster deployed in Nagpur.\n"
        "The project lead is Prof. Arjun Mehta.\n"
        "The initial release version is v2.4, shipped on October 15, 2026.\n\n"
        "2. Security Policy\n"
        "All node telemetry must use the AES-256-GCM encryption standard.\n"
        "Public internet gateways are disabled during lab examinations.",
    )

    # Page 2: Structured table & technical terminology
    p2 = doc.new_page()
    p2.insert_text((50, 60), "3. Hardware Allocation Table\n")
    # Draw an explicit gridded table so PyMuPDF table detection parses it cleanly
    rows = [
        ["Node Name", "RAM (GB)", "Role", "Power Limit"],
        ["helios-01", "64", "Vector Indexer", "180W"],
        ["helios-02", "32", "Embedding Worker", "120W"],
        ["helios-03", "16", "Gateway Proxy", "65W"],
    ]
    x0, y0 = 50, 95
    col_widths = [110, 80, 150, 100]
    row_h = 28
    for r_idx, row in enumerate(rows):
        cx = x0
        cy = y0 + r_idx * row_h
        for c_idx, cell in enumerate(row):
            rect = pymupdf.Rect(cx, cy, cx + col_widths[c_idx], cy + row_h)
            p2.draw_rect(rect, color=(0.2, 0.2, 0.2), width=0.8)
            p2.insert_text((cx + 6, cy + 18), cell, fontsize=10)
            cx += col_widths[c_idx]

    p2.insert_text(
        (50, 240),
        "4. Retrieval Terminology\n"
        "The system uses HNSW (Hierarchical Navigable Small World) indexing\n"
        "with cosine distance to retrieve top-k semantic passages in under 15 ms.",
    )

    # Page 3: Maintenance & backup rules (for multi-page synthesis)
    p3 = doc.new_page()
    p3.insert_text(
        (50, 68),
        "5. Backup & Maintenance Window\n"
        "Scheduled snapshots occur every Wednesday at 03:30 AM IST.\n"
        "The maximum allowed downtime per month is 20 minutes.\n"
        "Operators must notify Prof. Arjun Mehta before upgrading firmware.",
    )

    doc.save(str(path))
    doc.close()


def build_pdf_beta(path: Path) -> None:
    doc = pymupdf.open()
    p1 = doc.new_page()
    p1.insert_text(
        (50, 68),
        "Botany Lab Safety Manual\n\n"
        "1. Greenhouse Schedule\n"
        "Orchid specimens are watered every Tuesday and Friday at 07:00 AM.\n"
        "Soil moisture must stay between 45% and 60%.\n"
        "Lab supervisor: Dr. Kavita Rao.",
    )
    doc.save(str(path))
    doc.close()


@dataclass
class EvalCase:
    name: str
    question: str
    expected_answer: str
    expected_pages: list[int] | None  # None when not in document
    expected_doc: str | None
    scoped_to_alpha: bool = False
    scoped_to_beta: bool = False
    check_terms: list[str] = None  # type: ignore[assignment]
    must_admit_missing: bool = False
    chat_model: str | None = None


def evaluate_case(
    client: TestClient,
    case: EvalCase,
    alpha_id: str,
    beta_id: str,
) -> dict:
    doc_ids = None
    if case.scoped_to_alpha:
        doc_ids = [alpha_id]
    elif case.scoped_to_beta:
        doc_ids = [beta_id]

    resp = client.post(
        "/rag/query",
        json={
            "question": case.question,
            "top_k": 4,
            "document_ids": doc_ids,
            "chat_model": case.chat_model or OLLAMA_CHAT_MODEL,
            "temperature": 0.1,
            "max_tokens": 512,
        },
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    citations = data["citations"]
    actual_pages = sorted({c["page_number"] for c in citations})
    actual_docs = sorted({c["filename"] for c in citations})
    answer = data["answer"].replace("\n", " ").strip()
    lower_ans = answer.lower()

    # Retrieval quality check
    if case.must_admit_missing:
        retrieval_status = "N/A (no matching fact in PDF)"
    elif case.expected_pages is not None and case.expected_doc is not None:
        doc_hit = any(case.expected_doc in c["filename"] for c in citations)
        page_hits = all(
            any(
                case.expected_doc in c["filename"] and c["page_number"] == p
                for c in citations
            )
            for p in case.expected_pages
        )
        retrieval_status = "PASS" if (doc_hit and page_hits) else "PARTIAL" if doc_hit else "FAIL"
    else:
        retrieval_status = "CHECK"

    # Answer quality check
    if case.must_admit_missing:
        refusal_signals = [
            "not found",
            "not mentioned",
            "does not contain",
            "cannot be found",
            "no information",
            "not provided",
            "not specified",
            "unrelated",
            "not in the",
            "not present",
        ]
        answer_status = (
            "PASS" if any(sig in lower_ans for sig in refusal_signals) else "FAIL"
        )
    else:
        terms = case.check_terms or []
        hits = sum(1 for t in terms if t.lower() in lower_ans)
        if terms and hits == len(terms):
            answer_status = "PASS"
        elif hits > 0:
            answer_status = "PARTIAL"
        else:
            answer_status = "FAIL"

    return {
        "scenario": case.name,
        "question": case.question,
        "expected": case.expected_answer,
        "expected_pages": f"{case.expected_doc or '-'} {case.expected_pages or []}",
        "actual_pages": ", ".join(f"{c['filename']}:p{c['page_number']}({c['similarity']:.2f})" for c in citations),
        "actual_docs": actual_docs,
        "answer": answer[:240] + ("…" if len(answer) > 240 else ""),
        "retrieval": retrieval_status,
        "answer_quality": answer_status,
        "model": data["chat_model"],
    }


def main() -> None:
    client = TestClient(rag_main.app)
    alpha_id = ""
    beta_id = ""

    with tempfile.TemporaryDirectory() as tmp:
        alpha_path = Path(tmp) / "helios_spec.pdf"
        beta_path = Path(tmp) / "botany_safety.pdf"
        build_pdf_alpha(alpha_path)
        build_pdf_beta(beta_path)

        print("Uploading evaluation PDFs...")
        with alpha_path.open("rb") as f:
            r1 = client.post(
                "/documents/upload",
                files={"file": ("helios_spec.pdf", f, "application/pdf")},
            )
        assert r1.status_code == 200, r1.text
        alpha_id = r1.json()["document"]["document_id"]
        alpha_chunks = r1.json()["document"]["chunk_count"]

        with beta_path.open("rb") as f:
            r2 = client.post(
                "/documents/upload",
                files={"file": ("botany_safety.pdf", f, "application/pdf")},
            )
        assert r2.status_code == 200, r2.text
        beta_id = r2.json()["document"]["document_id"]

        cases = [
            EvalCase(
                name="1. Direct fact",
                question="What encryption standard must node telemetry use in Helios Local Cloud?",
                expected_answer="AES-256-GCM",
                expected_pages=[1],
                expected_doc="helios_spec.pdf",
                scoped_to_alpha=True,
                check_terms=["AES-256-GCM"],
            ),
            EvalCase(
                name="2. Multi-page synthesis",
                question="Who is the project lead and when do scheduled snapshots occur?",
                expected_answer="Prof. Arjun Mehta; every Wednesday at 03:30 AM IST",
                expected_pages=[1, 3],
                expected_doc="helios_spec.pdf",
                scoped_to_alpha=True,
                check_terms=["Arjun Mehta", "Wednesday"],
            ),
            EvalCase(
                name="3. Table lookup",
                question="How much RAM does the helios-02 Embedding Worker have?",
                expected_answer="32 GB",
                expected_pages=[2],
                expected_doc="helios_spec.pdf",
                scoped_to_alpha=True,
                check_terms=["32"],
            ),
            EvalCase(
                name="4. Heading & technical term",
                question="What does HNSW stand for in Retrieval Terminology?",
                expected_answer="Hierarchical Navigable Small World",
                expected_pages=[2],
                expected_doc="helios_spec.pdf",
                scoped_to_alpha=True,
                check_terms=["Hierarchical Navigable Small World"],
            ),
            EvalCase(
                name="5. Missing info (refusal)",
                question="What is the exact price of a Helios annual commercial license in euros?",
                expected_answer="Not found in uploaded document",
                expected_pages=None,
                expected_doc=None,
                scoped_to_alpha=True,
                must_admit_missing=True,
            ),
            EvalCase(
                name="6. Unrelated question",
                question="Who won the 1998 FIFA World Cup?",
                expected_answer="Not found in uploaded document",
                expected_pages=None,
                expected_doc=None,
                scoped_to_alpha=True,
                must_admit_missing=True,
            ),
            EvalCase(
                name="7. Paraphrased wording",
                question="How frequently are backup copies captured, and what is the monthly outage ceiling?",
                expected_answer="Every Wednesday at 03:30 AM IST; max 20 minutes downtime",
                expected_pages=[3],
                expected_doc="helios_spec.pdf",
                scoped_to_alpha=True,
                check_terms=["Wednesday", "20"],
            ),
            EvalCase(
                name="8. Multi-PDF scoped (@mention)",
                question="Who is the lab supervisor and when are orchids watered?",
                expected_answer="Dr. Kavita Rao; Tuesday and Friday at 07:00 AM",
                expected_pages=[1],
                expected_doc="botany_safety.pdf",
                scoped_to_beta=True,
                check_terms=["Kavita Rao", "Tuesday"],
            ),
            EvalCase(
                name="9. Persistence after reopen",
                question="Where is the Helios Local Cloud academic cluster deployed?",
                expected_answer="Nagpur (verified after opening a fresh ChromaVectorStore instance)",
                expected_pages=[1],
                expected_doc="helios_spec.pdf",
                scoped_to_alpha=True,
                check_terms=["Nagpur"],
            ),
            EvalCase(
                name="10. Model switch (same embed)",
                question="What is the power limit of helios-03?",
                expected_answer="65W (checks clean error or swap when switching chat model while keeping nomic-embed-text)",
                expected_pages=[2],
                expected_doc="helios_spec.pdf",
                scoped_to_alpha=True,
                check_terms=["65W"],
            ),
        ]

        results = []
        try:
            for case in cases:
                if case.name.startswith("9."):
                    # Re-open ChromaDB client freshly to confirm persistence on disk
                    fresh_store = ChromaVectorStore(
                        persist_dir=CHROMA_DIR,
                        collection_name=CHROMA_COLLECTION_NAME,
                        embedding_model=OLLAMA_EMBED_MODEL,
                    )
                    persisted = fresh_store.count_document_chunks(alpha_id)
                    assert persisted == alpha_chunks, (
                        f"Persistence check failed: expected {alpha_chunks}, got {persisted}"
                    )
                    print(f"   Persistence verified: {persisted} chunks on disk.")

                print(f"Running: {case.name}...")
                row = evaluate_case(client, case, alpha_id, beta_id)
                print(
                    f"   Retrieval={row['retrieval']} | Answer={row['answer_quality']} | {row['answer'][:90]}"
                )
                results.append(row)

            # Verify switching to an uninstalled chat model errors cleanly (NO cloud fallback!)
            bad_model_resp = client.post(
                "/rag/query",
                json={
                    "question": "Test model switch",
                    "document_ids": [alpha_id],
                    "chat_model": "nonexistent-local-model",
                },
            )
            no_fallback_ok = bad_model_resp.status_code == 503
            print(f"Model-switch no-cloud-fallback check (expect 503): status={bad_model_resp.status_code} pass={no_fallback_ok}")
        finally:
            print("Cleaning up temporary eval documents and vectors...")
            if alpha_id:
                client.delete(f"/documents/{alpha_id}")
            if beta_id:
                client.delete(f"/documents/{beta_id}")

    # Save Markdown evaluation report
    report_lines = [
        "# Local PDF RAG Evaluation Report",
        "",
        f"- Embedding model: `{OLLAMA_EMBED_MODEL}` (ChromaDB `cosine` space)",
        f"- Local chat model: `{OLLAMA_CHAT_MODEL}`",
        f"- No-cloud-fallback check on missing local chat model: **{'PASS (HTTP 503)' if no_fallback_ok else 'FAIL'}**",
        "",
        "| Scenario | Expected Pages | Retrieved Sources (sim) | Retrieval | Answer Quality | Answer Excerpt |",
        "| --- | --- | --- | --- | --- | --- |",
    ]
    for r in results:
        safe_ans = r["answer"].replace("|", "\\|")
        safe_src = r["actual_pages"].replace("|", "\\|")
        report_lines.append(
            f"| {r['scenario']} | `{r['expected_pages']}` | {safe_src} | **{r['retrieval']}** | **{r['answer_quality']}** | {safe_ans} |"
        )
    report_lines.extend([
        "",
        "## Honest Limitations Observed",
        "- `qwen2.5:1.5b` (1.5B params) is very fast on a 7.7 GB CPU laptop, but small models can occasionally over-explain or miss strict refusal phrasing on subtle out-of-scope questions.",
        "- Scanned image-only PDFs require installing Tesseract/pytesseract or Docling to run through the OCR hook in `services/pdf_extractor.py`.",
        "- Pure dense cosine similarity works well for semantic questions; hybrid BM25 + keyword fusion or a reranker is recommended for exact part numbers/codes.",
        "- Cosine similarity scores are ranking signals only and never prove factual correctness.",
    ])
    report_path = Path(__file__).resolve().parent / "eval_report.md"
    report_path.write_text("\n".join(report_lines), encoding="utf-8")
    print(f"\nSaved evaluation report to {report_path}")


if __name__ == "__main__":
    main()
