"use client";

import { ChevronDown, ExternalLink, FileText } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import type { RagSourceCitation } from "@/lib/rag/local-rag-client";
import { cn } from "@/lib/utils";

export function SourceReference({
  citations,
}: {
  citations: RagSourceCitation[];
}) {
  const [openChunkId, setOpenChunkId] = useState<string | null>(null);

  if (!citations || citations.length === 0) return null;

  return (
    <div className="mt-3.5 rounded-xl bg-zinc-50/90 p-3 ring-1 ring-zinc-200/80 dark:bg-white/[0.03] dark:ring-white/[0.08]">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          Retrieved Sources ({citations.length})
        </span>
        <span className="text-[10.5px] text-zinc-400 dark:text-zinc-500">
          Click a source to inspect the exact passage
        </span>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {citations.map((cite, idx) => {
          const isOpen = openChunkId === cite.chunk_id;
          return (
            <button
              aria-expanded={isOpen}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[12px] font-medium ring-1 transition-all",
                isOpen
                  ? "bg-indigo-50 text-indigo-700 ring-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-200 dark:ring-indigo-400/35"
                  : "bg-white text-zinc-700 ring-zinc-200/90 hover:bg-zinc-100 dark:bg-zinc-900 dark:text-zinc-300 dark:ring-white/10 dark:hover:bg-white/[0.08]"
              )}
              key={cite.chunk_id}
              onClick={() =>
                setOpenChunkId((curr) =>
                  curr === cite.chunk_id ? null : cite.chunk_id
                )
              }
              type="button"
            >
              <span className="font-mono text-[10.5px] text-zinc-400">
                [{idx + 1}]
              </span>
              <FileText className="size-3 shrink-0 text-rose-500 dark:text-rose-400" />
              <span className="max-w-[160px] truncate">{cite.filename}</span>
              <span className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-[10px] text-zinc-600 dark:bg-white/10 dark:text-zinc-300">
                p.{cite.page_number}
              </span>
              <ChevronDown
                className={cn(
                  "size-3 opacity-60 transition-transform",
                  isOpen && "rotate-180"
                )}
              />
            </button>
          );
        })}
      </div>

      <AnimatePresence initial={false}>
        {openChunkId && (
          <motion.div
            animate={{ height: "auto", opacity: 1 }}
            className="overflow-hidden"
            exit={{ height: 0, opacity: 0 }}
            initial={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
          >
            {citations
              .filter((c) => c.chunk_id === openChunkId)
              .map((cite) => (
                <div
                  className="mt-2.5 rounded-lg bg-white p-3 ring-1 ring-zinc-200/80 dark:bg-zinc-900 dark:ring-white/10"
                  key={cite.chunk_id}
                >
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                        {cite.filename} — Page {cite.page_number}
                      </span>
                      {cite.heading && (
                        <span className="text-indigo-600 dark:text-indigo-400">
                          · {cite.heading}
                        </span>
                      )}
                      <span
                        className="font-mono text-[10.5px] text-zinc-400"
                        title="Cosine similarity is a ranking signal, not proof of factual correctness"
                      >
                        sim {cite.similarity.toFixed(3)}
                      </span>
                    </div>
                    <a
                      className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                      href={`/api/knowledge-base/documents/${encodeURIComponent(
                        cite.document_id
                      )}/file#page=${cite.page_number}`}
                      rel="noopener noreferrer"
                      target="_blank"
                    >
                      <span>Open p.{cite.page_number}</span>
                      <ExternalLink className="size-3" />
                    </a>
                  </div>
                  <p className="max-h-52 overflow-y-auto whitespace-pre-wrap text-[12.5px] leading-relaxed text-zinc-700 dark:text-zinc-300">
                    {cite.text}
                  </p>
                </div>
              ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
