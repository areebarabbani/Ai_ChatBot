"use client";

import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FileText,
  Layers,
  Loader2,
  MessageSquare,
  RefreshCw,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { DocumentStatusBadge } from "@/components/knowledge-base/document-status";
import {
  fetchRagDocumentDetail,
  type RagChunkPreview,
  type RagDocument,
} from "@/lib/rag/local-rag-client";
import { formatBytes, formatRelativeTime } from "@/lib/storage";

interface DocumentListProps {
  documents: RagDocument[];
  busyId: string | null;
  onDelete: (doc: RagDocument) => void;
  onReprocess: (doc: RagDocument) => void;
}

export function DocumentList({
  documents,
  busyId,
  onDelete,
  onReprocess,
}: DocumentListProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [chunksByDoc, setChunksByDoc] = useState<
    Record<string, RagChunkPreview[]>
  >({});
  const [loadingChunksId, setLoadingChunksId] = useState<string | null>(null);

  const toggleChunks = async (docId: string) => {
    if (expandedId === docId) {
      setExpandedId(null);
      return;
    }
    setExpandedId(docId);
    if (!chunksByDoc[docId]) {
      setLoadingChunksId(docId);
      try {
        const detail = await fetchRagDocumentDetail(docId, true);
        setChunksByDoc((prev) => ({ ...prev, [docId]: detail.chunks ?? [] }));
      } catch {
        setChunksByDoc((prev) => ({ ...prev, [docId]: [] }));
      } finally {
        setLoadingChunksId(null);
      }
    }
  };

  if (documents.length === 0) {
    return (
      <div className="rounded-2xl bg-white p-8 text-center ring-1 ring-zinc-200/80 dark:bg-zinc-900/50 dark:ring-white/[0.08]">
        <FileText className="mx-auto mb-2.5 size-7 text-zinc-300 dark:text-zinc-600" />
        <p className="text-[14px] font-medium text-zinc-800 dark:text-zinc-200">
          No PDFs indexed yet
        </p>
        <p className="mt-1 text-[12.5px] text-zinc-500 dark:text-zinc-400">
          Upload a PDF above to extract text, build local embeddings, and ask
          questions with page citations.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {documents.map((doc) => {
        const isBusy = busyId === doc.document_id;
        const isExpanded = expandedId === doc.document_id;
        const chunks = chunksByDoc[doc.document_id] ?? [];

        return (
          <div
            className="overflow-hidden rounded-2xl bg-white ring-1 ring-zinc-200/80 transition-shadow hover:shadow-xs dark:bg-zinc-900/60 dark:ring-white/[0.08]"
            key={doc.document_id}
          >
            <div className="flex flex-wrap items-start justify-between gap-3 p-4">
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600 ring-1 ring-rose-500/15 dark:bg-rose-500/10 dark:text-rose-400 dark:ring-rose-400/20">
                  <FileText className="size-4" />
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      className="truncate text-[14px] font-semibold text-zinc-900 hover:text-indigo-600 dark:text-zinc-100 dark:hover:text-indigo-400"
                      href={`/api/knowledge-base/documents/${encodeURIComponent(doc.document_id)}/file`}
                      rel="noopener noreferrer"
                      target="_blank"
                      title="Open PDF in new tab"
                    >
                      {doc.filename}
                    </a>
                    <DocumentStatusBadge
                      hasWarning={Boolean(doc.warning_message)}
                      status={doc.status}
                    />
                  </div>

                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-zinc-500 dark:text-zinc-400">
                    <span>{formatBytes(doc.file_size_bytes)}</span>
                    <span>{doc.page_count} pages</span>
                    <span>{doc.chunk_count} chunks</span>
                    <span>~{doc.estimated_tokens.toLocaleString()} tokens</span>
                    {doc.embedding_model && (
                      <span className="font-mono text-[10.5px] text-zinc-400 dark:text-zinc-500">
                        {doc.embedding_model}
                      </span>
                    )}
                    <span>{formatRelativeTime(doc.updated_at)}</span>
                  </div>

                  {doc.warning_message && (
                    <div className="mt-2 flex items-start gap-1.5 rounded-lg bg-amber-50/80 px-2.5 py-1.5 text-[11.5px] text-amber-800 ring-1 ring-amber-500/20 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-400/20">
                      <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                      <span>{doc.warning_message}</span>
                    </div>
                  )}

                  {doc.error_message && (
                    <div className="mt-2 rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11.5px] text-rose-700 ring-1 ring-rose-500/20 dark:bg-rose-500/10 dark:text-rose-300 dark:ring-rose-400/20">
                      {doc.error_message}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                <button
                  className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[12px] font-medium text-zinc-600 ring-1 ring-zinc-200/80 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:ring-white/10 dark:hover:bg-white/[0.08]"
                  onClick={() => void toggleChunks(doc.document_id)}
                  type="button"
                >
                  {isExpanded ? (
                    <ChevronDown className="size-3.5" />
                  ) : (
                    <ChevronRight className="size-3.5" />
                  )}
                  <Layers className="size-3.5" />
                  <span>Chunks</span>
                </button>
                <Link
                  className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[12px] font-medium text-indigo-600 ring-1 ring-indigo-500/25 transition-colors hover:bg-indigo-50 dark:text-indigo-400 dark:ring-indigo-400/30 dark:hover:bg-indigo-500/10"
                  href={`/?rag=1&doc=${encodeURIComponent(doc.document_id)}`}
                >
                  <MessageSquare className="size-3.5" />
                  <span>Ask</span>
                </Link>
                <a
                  aria-label="Open PDF"
                  className="flex size-8 items-center justify-center rounded-lg text-zinc-500 ring-1 ring-zinc-200/80 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:ring-white/10 dark:hover:bg-white/[0.08]"
                  href={`/api/knowledge-base/documents/${encodeURIComponent(doc.document_id)}/file`}
                  rel="noopener noreferrer"
                  target="_blank"
                  title="Open PDF"
                >
                  <ExternalLink className="size-3.5" />
                </a>
                <button
                  aria-label="Reprocess document"
                  className="flex size-8 items-center justify-center rounded-lg text-zinc-500 ring-1 ring-zinc-200/80 transition-colors hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-50 dark:text-zinc-400 dark:ring-white/10 dark:hover:bg-white/[0.08]"
                  disabled={isBusy}
                  onClick={() => onReprocess(doc)}
                  title="Re-chunk & re-embed"
                  type="button"
                >
                  {isBusy ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="size-3.5" />
                  )}
                </button>
                <button
                  aria-label="Delete document"
                  className="flex size-8 items-center justify-center rounded-lg text-zinc-500 ring-1 ring-zinc-200/80 transition-colors hover:bg-rose-50 hover:text-rose-600 hover:ring-rose-500/25 disabled:opacity-50 dark:text-zinc-400 dark:ring-white/10 dark:hover:bg-rose-500/10 dark:hover:text-rose-400"
                  disabled={isBusy}
                  onClick={() => onDelete(doc)}
                  title="Delete PDF and all vectors"
                  type="button"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            </div>

            {isExpanded && (
              <div className="border-t border-zinc-100 bg-zinc-50/70 p-4 dark:border-white/[0.06] dark:bg-zinc-950/60">
                {loadingChunksId === doc.document_id ? (
                  <div className="flex items-center gap-2 text-[12.5px] text-zinc-500">
                    <Loader2 className="size-3.5 animate-spin" />
                    <span>Loading stored chunks from ChromaDB…</span>
                  </div>
                ) : chunks.length === 0 ? (
                  <p className="text-[12.5px] text-zinc-500">
                    No indexed chunks found for this document.
                  </p>
                ) : (
                  <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
                    {chunks.map((chunk) => (
                      <div
                        className="rounded-xl bg-white p-3 text-[12px] ring-1 ring-zinc-200/70 dark:bg-zinc-900/80 dark:ring-white/[0.07]"
                        key={chunk.chunk_id}
                      >
                        <div className="mb-1.5 flex flex-wrap items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                          <span className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono font-medium text-zinc-700 dark:bg-white/[0.08] dark:text-zinc-200">
                            Page {chunk.page_number}
                          </span>
                          <span className="font-mono">
                            Chunk #{chunk.chunk_index + 1}
                          </span>
                          <span>~{chunk.token_estimate} tokens</span>
                          {chunk.heading && (
                            <span className="truncate font-medium text-indigo-600 dark:text-indigo-400">
                              {chunk.heading}
                            </span>
                          )}
                        </div>
                        <p className="whitespace-pre-wrap leading-relaxed text-zinc-700 dark:text-zinc-300">
                          {chunk.text}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
