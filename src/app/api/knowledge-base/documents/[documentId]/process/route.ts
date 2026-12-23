import { NextResponse } from "next/server";
import { getRagBackendUrl } from "@/lib/rag/local-rag-client";

export async function POST(
  request: Request,
  context: { params: Promise<{ documentId: string }> }
) {
  const { documentId } = await context.params;
  try {
    const body = await request.json().catch(() => ({}));
    const res = await fetch(
      `${getRagBackendUrl()}/documents/${encodeURIComponent(documentId)}/process`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }
    );
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `Cannot reach local RAG backend: ${err.message}`
            : "Cannot reach local RAG backend.",
      },
      { status: 503 }
    );
  }
}
