"use client";

import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Database,
  RefreshCw,
  Server,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/app-provider";
import { DocumentList } from "@/components/knowledge-base/document-list";
import { DocumentUpload } from "@/components/knowledge-base/document-upload";
import { ThemeToggle } from "@/components/theme-toggle";
import {
  deleteRagDocument,
  fetchRagDocuments,
  fetchRagHealth,
  type RagDocument,
  type RagHealthResponse,
  reprocessRagDocument,
} from "@/lib/rag/local-rag-client";
import { cn } from "@/lib/utils";

export default function KnowledgeBasePage() {
  const { toast } = useApp();
  const [documents, setDocuments] = useState<RagDocument[]>([]);
  const [health, setHealth] = useState<RagHealthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [chunkSize, setChunkSize] = useState(500);
  const [chunkOverlap, setChunkOverlap] = useState(75);
  const [enableOcr, setEnableOcr] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [h, docs] = await Promise.all([
        fetchRagHealth(),
        fetchRagDocuments().catch((err) => {
          setError(
            err instanceof Error
              ? err.message
              : "Could not load Knowledge Base documents."
          );
          return [] as RagDocument[];
        }),
      ]);
      setHealth(h);
      setDocuments(docs);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      void refresh();
    });
    return () => window.cancelAnimationFrame(id);
  }, [refresh]);

  const handleUploaded = (
    doc: RagDocument,
    message: string,
    duplicate: boolean
  ) => {
    setDocuments((prev) => {
      const filtered = prev.filter((d) => d.document_id !== doc.document_id);
      return [doc, ...filtered];
    });
    toast(message, duplicate ? "info" : doc.status === "ready" ? "success" : "info");
    void fetchRagHealth().then(setHealth);
  };

  const handleReprocess = async (doc: RagDocument) => {
    setBusyId(doc.document_id);
    try {
      const updated = await reprocessRagDocument(doc.document_id, {
        chunkSizeTokens: chunkSize,
        chunkOverlapTokens: chunkOverlap,
        enableOcr,
      });
      setDocuments((prev) =>
        prev.map((d) => (d.document_id === updated.document_id ? updated : d))
      );
      toast(
        updated.status === "ready"
          ? `Re-indexed ${updated.filename} (${updated.chunk_count} chunks)`
          : updated.warning_message || updated.error_message || "Reprocessing finished",
        updated.status === "ready" ? "success" : "info"
      );
      void fetchRagHealth().then(setHealth);
    } catch (err) {
      toast(
        err instanceof Error ? err.message : "Failed to reprocess document.",
        "error"
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (doc: RagDocument) => {
    setBusyId(doc.document_id);
    try {
      const res = await deleteRagDocument(doc.document_id);
      setDocuments((prev) =>
        prev.filter((d) => d.document_id !== doc.document_id)
      );
      toast(
        `Deleted ${doc.filename} (${res.deleted_chunks} vectors removed)`,
        "info"
      );
      void fetchRagHealth().then(setHealth);
    } catch (err) {
      toast(
        err instanceof Error ? err.message : "Failed to delete document.",
        "error"
      );
    } finally {
      setBusyId(null);
    }
  };

  const totalChunks = documents.reduce((sum, d) => sum + d.chunk_count, 0);
  const totalTokens = documents.reduce((sum, d) => sum + d.estimated_tokens, 0);
  const backendOnline = health?.status === "ok" || health?.status === "degraded";

  return (
    <div className="min-h-dvh bg-zinc-50/70 pb-16 dark:bg-zinc-950">
      <header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-white/85 backdrop-blur-md dark:border-white/[0.07] dark:bg-zinc-950/85">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-zinc-600 ring-1 ring-zinc-200/80 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:ring-white/10 dark:hover:bg-white/[0.07] dark:hover:text-white"
              href="/?rag=1"
            >
              <ArrowLeft className="size-3.5" />
              <span>Back to chat</span>
            </Link>
            <div className="hidden h-4 w-px bg-zinc-200 sm:block dark:bg-white/10" />
            <div className="flex items-center gap-2">
              <Database className="size-4 text-emerald-600 dark:text-emerald-400" />
              <h1 className="text-[15px] font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                Local Knowledge Base
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-medium text-zinc-600 ring-1 ring-zinc-200/80 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:ring-white/10 dark:hover:bg-white/[0.07]"
              onClick={() => void refresh()}
              type="button"
            >
              <RefreshCw
                className={cn("size-3.5", loading && "animate-spin")}
              />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <ThemeToggle size="sm" />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 pt-6 sm:px-6 md:pt-8">
        {/* Local privacy & runtime status */}
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-2xl bg-white p-4 ring-1 ring-zinc-200/80 dark:bg-zinc-900/60 dark:ring-white/[0.08]">
            <div className="flex items-center gap-2 text-[12px] font-medium text-zinc-500 dark:text-zinc-400">
              <Server className="size-3.5" />
              <span>Local RAG Backend</span>
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              {health?.status === "ok" ? (
                <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <AlertCircle className="size-4 text-amber-500" />
              )}
              <span className="text-[14px] font-semibold text-zinc-900 dark:text-zinc-100">
                {health?.status === "ok"
                  ? "Online (100% Local)"
                  : backendOnline
                    ? "Degraded"
                    : "Offline"}
              </span>
            </div>
            <p className="mt-1 truncate font-mono text-[11px] text-zinc-400">
              embed: {health?.ollama?.embed_model ?? "nomic-embed-text"}
            </p>
          </div>

          <div className="rounded-2xl bg-white p-4 ring-1 ring-zinc-200/80 dark:bg-zinc-900/60 dark:ring-white/[0.08]">
            <div className="flex items-center gap-2 text-[12px] font-medium text-zinc-500 dark:text-zinc-400">
              <Database className="size-3.5" />
              <span>ChromaDB Vector Store</span>
            </div>
            <div className="mt-1.5 text-[18px] font-semibold tabular-nums text-zinc-900 dark:text-zinc-50">
              {totalChunks}{" "}
              <span className="text-[12.5px] font-normal text-zinc-500">
                chunks ({documents.length} PDFs)
              </span>
            </div>
            <p className="mt-0.5 font-mono text-[11px] text-zinc-400">
              space: {health?.chromadb?.distance_space ?? "cosine"} · ~
              {totalTokens.toLocaleString()} tokens
            </p>
          </div>

          <div className="rounded-2xl bg-white p-4 ring-1 ring-zinc-200/80 dark:bg-zinc-900/60 dark:ring-white/[0.08]">
            <div className="flex items-center gap-2 text-[12px] font-medium text-zinc-500 dark:text-zinc-400">
              <ShieldCheck className="size-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Offline Privacy Guarantee</span>
            </div>
            <div className="mt-1.5 text-[14px] font-semibold text-zinc-900 dark:text-zinc-100">
              No Cloud Fallback
            </div>
            <p className="mt-1 text-[11.5px] text-zinc-500 dark:text-zinc-400">
              PDFs, vectors, and answers stay on your machine via Ollama +
              ChromaDB.
            </p>
          </div>
        </section>

        {!backendOnline && !loading && (
          <div className="rounded-2xl bg-amber-50 p-4 text-[13px] text-amber-800 ring-1 ring-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-400/25">
            <p className="font-semibold">Local RAG backend is not running</p>
            <p className="mt-1 text-[12.5px] opacity-90">
              Start FastAPI with{" "}
              <code className="rounded bg-black/10 px-1.5 py-0.5 font-mono text-[11.5px] dark:bg-white/10">
                rag_backend\.venv\Scripts\uvicorn.exe main:app --host 127.0.0.1
                --port 8000
              </code>{" "}
              (from inside <code className="font-mono">rag_backend</code>) and
              ensure <code className="font-mono">ollama serve</code> is active.
            </p>
            {(health?.error || error) && (
              <p className="mt-1.5 font-mono text-[11.5px] opacity-80">
                {health?.error || error}
              </p>
            )}
          </div>
        )}

        {/* Upload */}
        <DocumentUpload
          chunkOverlapTokens={chunkOverlap}
          chunkSizeTokens={chunkSize}
          disabled={!backendOnline}
          enableOcr={enableOcr}
          onError={(msg) => toast(msg, "error")}
          onUploaded={handleUploaded}
        />

        {/* Chunking experiment settings */}
        <section className="rounded-2xl bg-white p-4 ring-1 ring-zinc-200/80 sm:p-5 dark:bg-zinc-900/60 dark:ring-white/[0.08]">
          <div className="mb-3 flex items-center gap-2">
            <SlidersHorizontal className="size-4 text-zinc-500" />
            <h2 className="text-[13.5px] font-semibold text-zinc-900 dark:text-zinc-100">
              Chunking & Extraction Settings (Experimental)
            </h2>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label
                className="mb-1 block text-[12px] font-medium text-zinc-600 dark:text-zinc-400"
                htmlFor="chunkSize"
              >
                Chunk size (tokens)
              </label>
              <input
                className="h-9 w-full rounded-lg bg-zinc-50 px-3 font-mono text-[13px] text-zinc-900 ring-1 ring-zinc-200 outline-hidden focus:ring-2 focus:ring-indigo-500/40 dark:bg-zinc-900 dark:text-zinc-100 dark:ring-white/10"
                id="chunkSize"
                max={1500}
                min={150}
                onChange={(e) => setChunkSize(Number(e.target.value) || 500)}
                step={50}
                type="number"
                value={chunkSize}
              />
            </div>
            <div>
              <label
                className="mb-1 block text-[12px] font-medium text-zinc-600 dark:text-zinc-400"
                htmlFor="chunkOverlap"
              >
                Chunk overlap (tokens)
              </label>
              <input
                className="h-9 w-full rounded-lg bg-zinc-50 px-3 font-mono text-[13px] text-zinc-900 ring-1 ring-zinc-200 outline-hidden focus:ring-2 focus:ring-indigo-500/40 dark:bg-zinc-900 dark:text-zinc-100 dark:ring-white/10"
                id="chunkOverlap"
                max={300}
                min={0}
                onChange={(e) => setChunkOverlap(Number(e.target.value) || 0)}
                step={15}
                type="number"
                value={chunkOverlap}
              />
            </div>
            <label className="flex cursor-pointer items-center gap-2.5 self-end rounded-lg bg-zinc-50 px-3 py-2 text-[12.5px] text-zinc-700 ring-1 ring-zinc-200 dark:bg-zinc-900 dark:text-zinc-300 dark:ring-white/10">
              <input
                checked={enableOcr}
                className="size-3.5 accent-indigo-600"
                onChange={(e) => setEnableOcr(e.target.checked)}
                type="checkbox"
              />
              <span>Try OCR on scanned pages</span>
            </label>
          </div>
        </section>

        {/* Document list */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-semibold text-zinc-900 dark:text-zinc-100">
              Indexed Documents ({documents.length})
            </h2>
            <span className="text-[12px] text-zinc-500 dark:text-zinc-400">
              Type <code className="font-mono">@</code> in chat to mention any
              document
            </span>
          </div>

          <DocumentList
            busyId={busyId}
            documents={documents}
            onDelete={(doc) => void handleDelete(doc)}
            onReprocess={(doc) => void handleReprocess(doc)}
          />
        </section>
      </main>
    </div>
  );
}
