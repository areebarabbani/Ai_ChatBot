import { NextResponse } from "next/server";
import type { APIProvider } from "@/lib/types";

interface ModelsRequestBody {
  provider?: APIProvider;
  apiKey?: string;
  baseUrl?: string;
}

const EXCLUDE_PATTERNS = [
  /embed/i,
  /nvclip/i,
  /detector/i,
  /safety-guard/i,
  /nemoguard/i,
  /gliner/i,
  /calibration/i,
  /rerank/i,
  /whisper/i,
  /tts/i,
  /dall-e/i,
  /moderation/i,
];

function isLikelyChatModel(id: string): boolean {
  return !EXCLUDE_PATTERNS.some((re) => re.test(id));
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as ModelsRequestBody;
    const provider = body.provider ?? "openai";
    const apiKey = body.apiKey?.trim() ?? "";

    if (provider === "builtin") {
      return NextResponse.json({
        models: [
          "Claude Sonnet 4.5",
          "Claude Opus 4.5",
          "GPT-4o",
          "Gemini 2.5 Pro",
          "Claude Haiku 4.5",
        ],
        source: "builtin",
      });
    }

    if (provider === "anthropic") {
      if (!apiKey) {
        return NextResponse.json(
          { error: "Enter an Anthropic API key first." },
          { status: 400 }
        );
      }
      const res = await fetch("https://api.anthropic.com/v1/models", {
        headers: {
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
        },
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        return NextResponse.json(
          {
            error:
              err?.error?.message ||
              `Failed to load Anthropic models (HTTP ${res.status}).`,
          },
          { status: res.status }
        );
      }
      const data = (await res.json()) as { data?: { id: string }[] };
      const models = (data.data ?? []).map((m) => m.id).filter(Boolean).sort();
      return NextResponse.json({ models, source: "anthropic" });
    }

    if (provider === "gemini") {
      if (!apiKey) {
        return NextResponse.json(
          { error: "Enter a Google Gemini API key first." },
          { status: 400 }
        );
      }
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(
          apiKey
        )}`
      );
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        return NextResponse.json(
          {
            error:
              err?.error?.message ||
              `Failed to load Gemini models (HTTP ${res.status}).`,
          },
          { status: res.status }
        );
      }
      const data = (await res.json()) as {
        models?: { name: string; supportedGenerationMethods?: string[] }[];
      };
      const models = (data.models ?? [])
        .filter((m) =>
          (m.supportedGenerationMethods ?? []).includes("generateContent")
        )
        .map((m) => m.name.replace(/^models\//, ""))
        .sort();
      return NextResponse.json({ models, source: "gemini" });
    }

    // OpenAI-compatible endpoint (NVIDIA Build, OpenAI, OpenRouter, Groq, Ollama, etc.)
    const rawBase = body.baseUrl?.trim() || "https://api.openai.com/v1";
    const baseUrl = rawBase.replace(/\/+$/, "");
    const headers: Record<string, string> = {};
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }

    const res = await fetch(`${baseUrl}/models`, { headers });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      let message = `Failed to load models from ${baseUrl} (HTTP ${res.status}).`;
      try {
        const parsed = JSON.parse(errText) as { error?: { message?: string }; detail?: string };
        message = parsed?.error?.message || parsed?.detail || message;
      } catch {
        if (errText && errText.length < 200) message = errText;
      }
      return NextResponse.json({ error: message }, { status: res.status });
    }

    const data = (await res.json()) as {
      data?: { id: string }[];
      models?: { name?: string; id?: string }[];
    };

    const rawIds =
      data.data?.map((m) => m.id) ??
      data.models?.map((m) => m.id || m.name || "") ??
      [];
    const unique = Array.from(new Set(rawIds.filter(Boolean))).sort();
    const chatModels = unique.filter(isLikelyChatModel);
    return NextResponse.json({
      models: chatModels.length > 0 ? chatModels : unique,
      totalCount: unique.length,
      endpoint: baseUrl,
      source: "openai-compatible",
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Could not reach the models endpoint.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
