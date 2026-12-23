import { NextResponse } from "next/server";
import { getRagBackendUrl } from "@/lib/rag/local-rag-client";

const MAX_BYTES = 25 * 1024 * 1024;

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "No PDF file provided." },
        { status: 400 }
      );
    }
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      return NextResponse.json(
        { error: "Only .pdf files can be indexed in the Knowledge Base." },
        { status: 400 }
      );
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { error: "PDF file exceeds the 25 MB limit." },
        { status: 413 }
      );
    }

    const res = await fetch(`${getRagBackendUrl()}/documents/upload`, {
      method: "POST",
      body: formData,
    });
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `Local RAG backend unreachable: ${err.message}`
            : "Local RAG backend unreachable.",
      },
      { status: 503 }
    );
  }
}
