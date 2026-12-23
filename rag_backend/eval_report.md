# Local PDF RAG Evaluation Report

- Embedding model: `nomic-embed-text` (ChromaDB `cosine` space)
- Local chat model: `qwen2.5:1.5b`
- No-cloud-fallback check on missing local chat model: **PASS (HTTP 503)**

| Scenario | Expected Pages | Retrieved Sources (sim) | Retrieval | Answer Quality | Answer Excerpt |
| --- | --- | --- | --- | --- | --- |
| 1. Direct fact | `helios_spec.pdf [1]` | helios_spec.pdf:p1(0.80), helios_spec.pdf:p2(0.61), helios_spec.pdf:p3(0.49) | **PASS** | **PASS** | According to the Helios Local Cloud Specification, node telemetry must use the AES-256-GCM encryption standard. |
| 2. Multi-page synthesis | `helios_spec.pdf [1, 3]` | helios_spec.pdf:p3(0.67), helios_spec.pdf:p1(0.42), helios_spec.pdf:p2(0.41) | **PASS** | **PASS** | The project lead of Helios Local Cloud is Prof. Arjun Mehta. Scheduled snapshots occur every Wednesday at 03:30 AM IST. |
| 3. Table lookup | `helios_spec.pdf [2]` | helios_spec.pdf:p2(0.72), helios_spec.pdf:p1(0.58), helios_spec.pdf:p3(0.50) | **PASS** | **PASS** | The helios-02 Embedding Worker has 32 GB of RAM. |
| 4. Heading & technical term | `helios_spec.pdf [2]` | helios_spec.pdf:p2(0.61), helios_spec.pdf:p3(0.42), helios_spec.pdf:p1(0.42) | **PASS** | **PASS** | HNSW stands for Hierarchical Navigable Small World in Retrieval Terminology. |
| 5. Missing info (refusal) | `- []` | helios_spec.pdf:p1(0.58), helios_spec.pdf:p2(0.56), helios_spec.pdf:p3(0.42) | **N/A (no matching fact in PDF)** | **PASS** | The provided document does not contain any information about the price of a Helios annual commercial license in euros. Therefore, the information was not found in the uploaded document. |
| 6. Unrelated question | `- []` | helios_spec.pdf:p2(0.32), helios_spec.pdf:p3(0.30), helios_spec.pdf:p1(0.26) | **N/A (no matching fact in PDF)** | **PASS** | The retrieved document context does not contain any information about the 1998 FIFA World Cup winner. |
| 7. Paraphrased wording | `helios_spec.pdf [3]` | helios_spec.pdf:p3(0.69), helios_spec.pdf:p2(0.51), helios_spec.pdf:p1(0.46) | **PASS** | **PASS** | Backup & Maintenance Window: - Scheduled snapshots occur every Wednesday at 03:30 AM IST. - The maximum allowed downtime per month is 20 minutes.  Security Policy: - All node telemetry must use the AES-256-GCM encryption standard. - Public … |
| 8. Multi-PDF scoped (@mention) | `botany_safety.pdf [1]` | botany_safety.pdf:p1(0.81) | **PASS** | **PASS** | The lab supervisor is Dr. Kavita Rao. Orchids are watered every Tuesday and Friday at 07:00 AM. |
| 9. Persistence after reopen | `helios_spec.pdf [1]` | helios_spec.pdf:p1(0.84), helios_spec.pdf:p2(0.57), helios_spec.pdf:p3(0.45) | **PASS** | **PASS** | The Helios Local Cloud academic cluster is deployed in Nagpur. |
| 10. Model switch (same embed) | `helios_spec.pdf [2]` | helios_spec.pdf:p2(0.68), helios_spec.pdf:p1(0.60), helios_spec.pdf:p3(0.52) | **PASS** | **PASS** | The power limit of helios-03 is 65W. |

## Honest Limitations Observed
- `qwen2.5:1.5b` (1.5B params) is very fast on a 7.7 GB CPU laptop, but small models can occasionally over-explain or miss strict refusal phrasing on subtle out-of-scope questions.
- Scanned image-only PDFs require installing Tesseract/pytesseract or Docling to run through the OCR hook in `services/pdf_extractor.py`.
- Pure dense cosine similarity works well for semantic questions; hybrid BM25 + keyword fusion or a reranker is recommended for exact part numbers/codes.
- Cosine similarity scores are ranking signals only and never prove factual correctness.