import { NextResponse } from "next/server";
import { getRagBackendUrl } from "@/lib/rag/local-rag-client";

export async function GET() {
  try {
    const res = await fetch(`${getRagBackendUrl()}/documents`, {
      cache: "no-store",
    });
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch (err) {
    return NextResponse.json(
      {
        documents: [],
        count: 0,
        error:
          err instanceof Error
            ? `Cannot reach local RAG backend: ${err.message}`
            : "Cannot reach local RAG backend.",
      },
      { status: 503 }
    );
  }
}
