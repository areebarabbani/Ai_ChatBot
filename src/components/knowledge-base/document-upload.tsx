"use client";

import { FileUp, Loader2, Upload } from "lucide-react";
import { type DragEvent, useRef, useState } from "react";
import {
  type RagDocument,
  uploadRagPdf,
} from "@/lib/rag/local-rag-client";
import { cn } from "@/lib/utils";

interface DocumentUploadProps {
  onUploaded: (doc: RagDocument, message: string, duplicate: boolean) => void;
  onError: (message: string) => void;
  chunkSizeTokens?: number;
  chunkOverlapTokens?: number;
  enableOcr?: boolean;
  disabled?: boolean;
}

export function DocumentUpload({
  onUploaded,
  onError,
  chunkSizeTokens = 500,
  chunkOverlapTokens = 75,
  enableOcr = false,
  disabled = false,
}: DocumentUploadProps) {
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [activeFile, setActiveFile] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const handleFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0 || uploading || disabled) return;

    setUploading(true);
    try {
      for (const file of files) {
        if (!file.name.toLowerCase().endsWith(".pdf")) {
          onError(`Skipped "${file.name}" — only .pdf files are supported.`);
          continue;
        }
        if (file.size > 25 * 1024 * 1024) {
          onError(`Skipped "${file.name}" — file exceeds the 25 MB limit.`);
          continue;
        }
        setActiveFile(file.name);
        const result = await uploadRagPdf(file, {
          chunkSizeTokens,
          chunkOverlapTokens,
          enableOcr,
        });
        onUploaded(result.document, result.message, result.duplicate);
      }
    } catch (err) {
      onError(
        err instanceof Error ? err.message : "Failed to upload and index PDF."
      );
    } finally {
      setUploading(false);
      setActiveFile(null);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files?.length) {
      void handleFiles(e.dataTransfer.files);
    }
  };

  return (
    <div
      className={cn(
        "relative flex flex-col items-center justify-center rounded-2xl border border-dashed px-6 py-8 text-center transition-all",
        dragging
          ? "border-indigo-500 bg-indigo-50/70 dark:border-indigo-400 dark:bg-indigo-500/10"
          : "border-zinc-300/90 bg-white hover:border-zinc-400 dark:border-white/15 dark:bg-zinc-900/50 dark:hover:border-white/25",
        (disabled || uploading) && "opacity-75"
      )}
      onDragLeave={() => setDragging(false)}
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled && !uploading) setDragging(true);
      }}
      onDrop={onDrop}
    >
      <input
        accept=".pdf,application/pdf"
        aria-label="Upload PDF documents"
        className="sr-only"
        disabled={disabled || uploading}
        multiple
        onChange={(e) => {
          if (e.target.files?.length) {
            void handleFiles(e.target.files);
          }
        }}
        ref={inputRef}
        type="file"
      />

      <span className="mb-3 flex size-11 items-center justify-center rounded-xl bg-zinc-100 text-zinc-700 ring-1 ring-zinc-200/80 dark:bg-white/[0.06] dark:text-zinc-200 dark:ring-white/10">
        {uploading ? (
          <Loader2 className="size-5 animate-spin text-indigo-600 dark:text-indigo-400" />
        ) : (
          <FileUp className="size-5" />
        )}
      </span>

      <h3 className="text-[14px] font-semibold text-zinc-900 dark:text-zinc-100">
        {uploading
          ? `Extracting & indexing ${activeFile ?? "PDF"}…`
          : "Upload PDF to Local Knowledge Base"}
      </h3>
      <p className="mt-1 max-w-md text-[12.5px] leading-relaxed text-zinc-500 dark:text-zinc-400">
        Processed strictly on your computer using PyMuPDF, chunked (~
        {chunkSizeTokens} tokens / {chunkOverlapTokens} overlap), embedded with
        Ollama, and stored persistently in local ChromaDB.
      </p>

      <button
        className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-xl bg-zinc-900 px-4 text-[13px] font-medium text-white transition-colors hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
        disabled={disabled || uploading}
        onClick={() => inputRef.current?.click()}
        type="button"
      >
        <Upload className="size-3.5" />
        <span>{uploading ? "Indexing…" : "Choose PDF file"}</span>
      </button>
      <p className="mt-2 text-[11px] text-zinc-400 dark:text-zinc-500">
        Supports drag-and-drop · Max 25 MB per PDF · Never stored in localStorage
      </p>
    </div>
  );
}
