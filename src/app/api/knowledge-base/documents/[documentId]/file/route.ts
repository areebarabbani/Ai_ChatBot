import { NextResponse } from "next/server";
import { getRagBackendUrl } from "@/lib/rag/local-rag-client";

export async function GET(
  _request: Request,
  context: { params: Promise<{ documentId: string }> }
) {
  const { documentId } = await context.params;
  try {
    const res = await fetch(
      `${getRagBackendUrl()}/documents/${encodeURIComponent(documentId)}/file`,
      { cache: "no-store" }
    );
    if (!res.ok) {
      const text = await res.text().catch(() => "File not found.");
      return NextResponse.json({ error: text }, { status: res.status });
    }
    const contentDisposition =
      res.headers.get("content-disposition") || "inline";
    return new Response(res.body, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": contentDisposition,
      },
    });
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
