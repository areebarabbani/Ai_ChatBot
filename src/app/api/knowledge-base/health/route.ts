import { NextResponse } from "next/server";
import { getRagBackendUrl } from "@/lib/rag/local-rag-client";

export async function GET() {
  const url = `${getRagBackendUrl()}/health`;
  try {
    const res = await fetch(url, { cache: "no-store" });
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch (err) {
    return NextResponse.json(
      {
        status: "offline",
        local_only: true,
        error:
          err instanceof Error
            ? `Local RAG backend unreachable (${url}): ${err.message}`
            : `Local RAG backend unreachable (${url}).`,
      },
      { status: 503 }
    );
  }
}
