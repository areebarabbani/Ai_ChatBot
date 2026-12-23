import { NextResponse } from "next/server";
import { getRagBackendUrl } from "@/lib/rag/local-rag-client";

/**
 * Strictly local PDF RAG proxy route.
 * Never falls back to any external cloud AI provider.
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const res = await fetch(`${getRagBackendUrl()}/rag/query`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: request.signal,
      body: JSON.stringify(body),
    });

    const contentType = res.headers.get("content-type") || "";
    if (res.ok && contentType.includes("text/event-stream")) {
      return new Response(res.body, {
        status: 200,
        headers: {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
        },
      });
    }

    const data = await res.json().catch(() => ({
      error: `Local RAG backend returned HTTP ${res.status}.`,
    }));
    return NextResponse.json(data, { status: res.status });
  } catch (err) {
    const message =
      err instanceof Error
        ? `Cannot reach local RAG backend (${getRagBackendUrl()}). Make sure FastAPI and Ollama are running locally. Details: ${err.message}`
        : "Cannot reach local RAG backend.";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}
