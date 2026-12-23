export type RagDocumentStatus =
  | "pending"
  | "processing"
  | "ready"
  | "needs_ocr"
  | "failed";

export interface RagDocument {
  document_id: string;
  filename: string;
  stored_path: string;
  file_hash: string;
  file_size_bytes: number;
  status: RagDocumentStatus;
  error_message?: string | null;
  warning_message?: string | null;
  page_count: number;
  empty_pages: number[];
  scanned_pages: number[];
  chunk_count: number;
  estimated_tokens: number;
  embedding_model?: string | null;
  chunk_size_tokens?: number | null;
  chunk_overlap_tokens?: number | null;
  created_at: string;
  updated_at: string;
}

export interface RagChunkPreview {
  chunk_id: string;
  page_number: number;
  chunk_index: number;
  heading?: string | null;
  token_estimate: number;
  embedding_model: string;
  text: string;
}

export interface RagSourceCitation {
  chunk_id: string;
  document_id: string;
  filename: string;
  page_number: number;
  chunk_index: number;
  heading?: string | null;
  similarity: number;
  distance: number;
  excerpt: string;
  text: string;
  token_estimate: number;
}

export interface RagHealthResponse {
  status: "ok" | "degraded" | "offline";
  local_only: boolean;
  ollama?: {
    reachable: boolean;
    base_url: string;
    models: string[];
    embed_model: string;
    embed_model_ready: boolean;
    chat_model: string;
    chat_model_ready: boolean;
    error?: string | null;
  };
  chromadb?: {
    ok: boolean;
    collection_name?: string;
    persist_dir?: string;
    distance_space?: string;
    embedding_model?: string;
    total_chunks?: number;
    error?: string | null;
  };
  documents_count?: number;
  defaults?: {
    chunk_size_tokens: number;
    chunk_overlap_tokens: number;
    max_pdf_size_mb: number;
  };
  error?: string;
}

export interface RagUploadResponse {
  document: RagDocument;
  duplicate: boolean;
  message: string;
}

export function getRagBackendUrl(): string {
  return (process.env.RAG_BACKEND_URL || "http://127.0.0.1:8000").replace(
    /\/+$/,
    ""
  );
}

export async function fetchRagDocuments(): Promise<RagDocument[]> {
  const res = await fetch("/api/knowledge-base/documents", {
    cache: "no-store",
  });
  const data = (await res.json()) as {
    documents?: RagDocument[];
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || `Failed to load documents (${res.status})`);
  }
  return data.documents ?? [];
}

export async function fetchRagDocumentDetail(
  documentId: string,
  includeChunks = false
): Promise<RagDocument & { chunks?: RagChunkPreview[] }> {
  const res = await fetch(
    `/api/knowledge-base/documents/${encodeURIComponent(documentId)}${
      includeChunks ? "?include_chunks=true" : ""
    }`,
    { cache: "no-store" }
  );
  const data = (await res.json()) as RagDocument & {
    chunks?: RagChunkPreview[];
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || `Failed to load document (${res.status})`);
  }
  return data;
}

export async function uploadRagPdf(
  file: File,
  options?: {
    chunkSizeTokens?: number;
    chunkOverlapTokens?: number;
    enableOcr?: boolean;
  }
): Promise<RagUploadResponse> {
  const form = new FormData();
  form.append("file", file);
  form.append("auto_process", "true");
  if (options?.chunkSizeTokens) {
    form.append("chunk_size_tokens", String(options.chunkSizeTokens));
  }
  if (options?.chunkOverlapTokens !== undefined) {
    form.append("chunk_overlap_tokens", String(options.chunkOverlapTokens));
  }
  if (options?.enableOcr) {
    form.append("enable_ocr", "true");
  }

  const res = await fetch("/api/knowledge-base/upload", {
    method: "POST",
    body: form,
  });
  const data = (await res.json()) as RagUploadResponse & {
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(
      data.error || data.detail || `PDF upload failed (${res.status})`
    );
  }
  return data;
}

export async function reprocessRagDocument(
  documentId: string,
  options?: {
    chunkSizeTokens?: number;
    chunkOverlapTokens?: number;
    enableOcr?: boolean;
  }
): Promise<RagDocument> {
  const res = await fetch(
    `/api/knowledge-base/documents/${encodeURIComponent(documentId)}/process`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chunk_size_tokens: options?.chunkSizeTokens,
        chunk_overlap_tokens: options?.chunkOverlapTokens,
        enable_ocr: options?.enableOcr ?? false,
      }),
    }
  );
  const data = (await res.json()) as RagDocument & {
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(
      data.error || data.detail || `Reprocess failed (${res.status})`
    );
  }
  return data;
}

export async function deleteRagDocument(
  documentId: string
): Promise<{ deleted: boolean; deleted_chunks: number }> {
  const res = await fetch(
    `/api/knowledge-base/documents/${encodeURIComponent(documentId)}`,
    { method: "DELETE" }
  );
  const data = (await res.json()) as {
    deleted: boolean;
    deleted_chunks: number;
    error?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(
      data.error || data.detail || `Delete failed (${res.status})`
    );
  }
  return data;
}

export async function fetchRagHealth(): Promise<RagHealthResponse> {
  try {
    const res = await fetch("/api/knowledge-base/health", {
      cache: "no-store",
    });
    const data = (await res.json()) as RagHealthResponse;
    if (!res.ok) {
      return {
        status: "offline",
        local_only: true,
        error: data.error || `Backend returned HTTP ${res.status}`,
      };
    }
    return data;
  } catch (err) {
    return {
      status: "offline",
      local_only: true,
      error:
        err instanceof Error
          ? err.message
          : "Local RAG backend is not reachable.",
    };
  }
}
