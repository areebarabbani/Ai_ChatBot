import { NextResponse } from "next/server";
import { getRagBackendUrl } from "@/lib/rag/local-rag-client";

export async function GET(
  request: Request,
  context: { params: Promise<{ documentId: string }> }
) {
  const { documentId } = await context.params;
  const { searchParams } = new URL(request.url);
  const includeChunks = searchParams.get("include_chunks") === "true";
  try {
    const res = await fetch(
      `${getRagBackendUrl()}/documents/${encodeURIComponent(documentId)}${
        includeChunks ? "?include_chunks=true" : ""
      }`,
      { cache: "no-store" }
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

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ documentId: string }> }
) {
  const { documentId } = await context.params;
  try {
    const res = await fetch(
      `${getRagBackendUrl()}/documents/${encodeURIComponent(documentId)}`,
      { method: "DELETE" }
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
