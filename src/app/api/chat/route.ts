import { NextResponse } from "next/server";
import { buildProfileSummaryText } from "@/lib/storage";
import type { MemoryItem } from "@/components/kokonutui/ai-memory";
import type { ReasoningStep } from "@/components/kokonutui/ai-reasoning";
import { isProviderReady, type UserSettings } from "@/lib/types";

interface IncomingMessage {
  role: "user" | "assistant";
  content: string;
}

interface ChatRequestBody {
  messages: IncomingMessage[];
  model?: string;
  effort?: string | null;
  command?: string | null;
  attachments?: { name: string; size: number; type: string }[];
  settings?: UserSettings;
  memories?: MemoryItem[];
}

function buildSystemPrompt(
  settings?: UserSettings,
  memories?: MemoryItem[],
  command?: string | null
): string {
  const lines: string[] = [
    "You are Nova, a thoughtful, accurate AI assistant inside NovaChat.",
    "Use clear Markdown formatting when helpful (short paragraphs, bullet lists, fenced code blocks with language tags).",
  ];

  if (settings) {
    lines.push(
      `Preferred response style: ${settings.preferences.responseStyle}.`
    );
    if (settings.preferences.includeProfileInContext) {
      const profileSummary = buildProfileSummaryText(settings);
      if (profileSummary) {
        lines.push("User profile context:\n" + profileSummary);
      }
    } else if (settings.preferences.customInstructions) {
      lines.push(
        `Custom instructions:\n${settings.preferences.customInstructions}`
      );
    }
  }

  if (memories && memories.length > 0 && settings?.preferences.includeProfileInContext !== false) {
    lines.push(
      "Remembered facts about the user:\n" +
        memories.map((m) => `- [${m.group}] ${m.text}`).join("\n")
    );
  }

  if (command) {
    const commandInstructions: Record<string, string> = {
      summarize: "Focus on producing a crisp, structured summary with key takeaways.",
      translate: "Translate the user's text accurately and note any helpful nuances.",
      explain: "Explain step by step in plain, approachable language with a quick example.",
      code: "Provide clean, well-typed, production-ready code with brief usage notes.",
      brainstorm: "Generate diverse, creative, and actionable ideas grouped logically.",
      profile: "Directly summarize what you currently know about the user from their stored profile and memories.",
    };
    if (commandInstructions[command]) {
      lines.push(commandInstructions[command]);
    }
  }

  return lines.join("\n\n");
}

function generateBuiltinReasoning(
  prompt: string,
  effort: string | null,
  settings?: UserSettings,
  memories?: MemoryItem[],
  command?: string | null
): ReasoningStep[] {
  if (!settings?.preferences.showReasoning || effort === null) return [];
  const lower = prompt.toLowerCase();
  const hasProfile =
    Boolean(settings?.preferences.includeProfileInContext) &&
    Boolean(
      settings?.profile.fullName ||
        settings?.profile.displayName ||
        settings?.profile.role ||
        settings?.profile.bio
    );
  const steps: ReasoningStep[] = [
    {
      id: "r-parse",
      kind: "thought",
      text: command
        ? `Detected /${command} command. Framing the response in a ${settings.preferences.responseStyle.toLowerCase()} style.`
        : `Parsing user intent and matching tone to the configured "${settings.preferences.responseStyle}" response style.`,
    },
  ];

  if (hasProfile || (memories && memories.length > 0)) {
    steps.push({
      id: "r-read",
      kind: "read",
      text: hasProfile
        ? `Loaded stored profile context${memories?.length ? ` and ${memories.length} saved memories` : ""}`
        : `Loaded ${memories?.length} saved user memories`,
    });
  }

  if (effort === "High" || lower.includes("compare") || lower.includes("plan") || lower.includes("code") || lower.includes("build")) {
    steps.push({
      id: "r-structure",
      kind: "thought",
      text: "Structuring the reply into clear sections with concrete next steps so it is easy to scan and act on.",
    });
  }

  return steps;
}

function generateBuiltinReply(body: ChatRequestBody): {
  reply: string;
  reasoningSteps: ReasoningStep[];
} {
  const lastUser = [...(body.messages ?? [])]
    .reverse()
    .find((m) => m.role === "user");
  const prompt = lastUser?.content?.trim() ?? "";
  const lower = prompt.toLowerCase();
  const settings = body.settings;
  const memories = body.memories ?? [];
  const profile = settings?.profile;
  const includeProfile = settings?.preferences.includeProfileInContext ?? true;
  const style = settings?.preferences.responseStyle ?? "Balanced";
  const name = includeProfile
    ? profile?.displayName?.trim() || profile?.fullName?.trim().split(/\s+/)[0] || ""
    : "";
  const greeting = name ? `${name}, ` : "";
  const attachments = body.attachments ?? [];

  const reasoningSteps = generateBuiltinReasoning(
    prompt,
    body.effort ?? null,
    settings,
    memories,
    body.command ?? null
  );

  // Explicit profile / memory inspection
  if (
    body.command === "profile" ||
    lower.includes("who am i") ||
    lower.includes("what do you know about me") ||
    lower.includes("my profile") ||
    lower.includes("my settings") ||
    lower.includes("remember about me")
  ) {
    if (!includeProfile) {
      return {
        reasoningSteps,
        reply: `Profile context sharing is currently **turned off** in your [Settings](/settings).\n\nTurn on **"Include profile info in chat context"** under **AI Preferences** if you'd like me to personalize replies using your stored profile and memories.`,
      };
    }

    const lines: string[] = [];
    if (profile?.fullName) lines.push(`- **Name:** ${profile.fullName}`);
    if (profile?.displayName) lines.push(`- **Preferred name:** ${profile.displayName}`);
    if (profile?.role) lines.push(`- **Role:** ${profile.role}`);
    if (profile?.location) lines.push(`- **Location:** ${profile.location}`);
    if (profile?.email) lines.push(`- **Email:** ${profile.email}`);
    if (profile?.website) lines.push(`- **Website:** ${profile.website}`);
    if (profile?.bio) lines.push(`- **Bio:** ${profile.bio}`);

    const profileSection =
      lines.length > 0
        ? `Here is what I currently see from your stored profile:\n\n${lines.join("\n")}`
        : `You haven't filled out your profile details yet — visit [Settings](/settings) to add your name, role, location, and bio, and I'll automatically weave them into future conversations.`;

    const memorySection =
      memories.length > 0
        ? `\n\n**Saved memories (${memories.length}):**\n\n${memories
            .map((m) => `- **${m.group}:** ${m.text}`)
            .join("\n")}`
        : "";

    const styleSection = `\n\n**Active preferences:** \`${body.model ?? settings?.preferences.defaultModel}\` · **${style}** style${
      settings?.preferences.customInstructions
        ? ` · Custom instructions active`
        : ""
    }.`;

    return {
      reasoningSteps,
      reply: `${profileSection}${memorySection}${styleSection}`,
    };
  }

  // Attachment acknowledgement
  const attachmentNote =
    attachments.length > 0
      ? `\n\n> Attached ${attachments.length === 1 ? "file" : `${attachments.length} files`}: ${attachments
          .map((a) => `\`${a.name}\``)
          .join(", ")}. Connect an API key in [Settings](/settings) for deep live parsing of file contents.`
      : "";

  // Code requests
  if (
    body.command === "code" ||
    lower.includes("code") ||
    lower.includes("function") ||
    lower.includes("react") ||
    lower.includes("typescript") ||
    lower.includes("component")
  ) {
    return {
      reasoningSteps,
      reply: `Sure${name ? `, ${name}` : ""} — here's a clean TypeScript starting point tailored to your request (*${prompt.slice(0, 80)}${prompt.length > 80 ? "…" : ""}*):\n\n\`\`\`ts\nexport interface TaskResult<T> {\n  ok: boolean;\n  data?: T;\n  error?: string;\n}\n\nexport async function runWithFallback<T>(\n  task: () => Promise<T>,\n  fallback: T\n): Promise<TaskResult<T>> {\n  try {\n    const data = await task();\n    return { ok: true, data };\n  } catch (err) {\n    const message = err instanceof Error ? err.message : "Unknown error";\n    return { ok: false, data: fallback, error: message };\n  }\n}\n\`\`\`\n\n**Why this works well:**\n- Keeps error handling explicit without leaking unhandled rejections.\n- Preserves full generic type inference across callers.\n- Easy to drop into Next.js Server Actions, API routes, or client hooks.\n\nWant me to adapt this to a specific framework or write unit tests?${attachmentNote}`,
    };
  }

  // Summarize command
  if (body.command === "summarize" || lower.includes("summarize")) {
    return {
      reasoningSteps,
      reply: `Here's a structured summary framework for your text:\n\n- **Core point:** Distill the central claim or outcome into one crisp sentence.\n- **Key details:** Pull out the 3–5 facts, numbers, or decisions that matter most.\n- **Action items:** List concrete next steps, owners, and deadlines.\n\nPaste the full notes or attach a document here and I'll tighten it down${style === "Concise" ? " into bullet points only" : " with a clean executive overview"}.${attachmentNote}`,
    };
  }

  // Translate command
  if (body.command === "translate" || lower.includes("translate")) {
    return {
      reasoningSteps,
      reply: `I'm ready to translate${name ? `, ${name}` : ""}. Tell me the **target language** and desired **tone** (formal, casual, or natural localized phrasing), and drop the text below.\n\nI can also provide side-by-side comparisons and highlight idioms that don't translate literally.${attachmentNote}`,
    };
  }

  // Explain command
  if (body.command === "explain" || lower.startsWith("explain") || lower.includes("how does")) {
    return {
      reasoningSteps,
      reply: `Let's break **"${prompt.slice(0, 90)}${prompt.length > 90 ? "…" : ""}"** down step by step:\n\n1. **The big picture:** Start with what problem it solves and why teams reach for it.\n2. **How it works:** Trace the inputs, core transformation, and output without jargon.\n3. **A concrete example:** Map the concept onto a real scenario you already know.\n4. **Common pitfalls:** Call out the edge cases worth watching for early.\n\n*Tip:* You can connect OpenAI, Anthropic, or Gemini in [Settings](/settings) anytime for live deep-dive explanations powered by your own API key.${attachmentNote}`,
    };
  }

  // Brainstorm command
  if (body.command === "brainstorm" || lower.includes("idea") || lower.includes("brainstorm")) {
    return {
      reasoningSteps,
      reply: `Here are a few crisp directions to spark ideas${profile?.role ? ` as a **${profile.role}**` : ""}:\n\n- **Quick win:** Ship the smallest version that proves the core workflow in one afternoon.\n- **Differentiator:** Add one memorable micro-interaction (like inline memory, context preview, or keyboard-first navigation).\n- **Leverage automation:** Turn your most repetitive step into a reusable slash command or preset.\n- **Edge-case polish:** Design empty states, loading indicators, and error recovery as first-class screens.\n\nTell me which angle feels closest to what you're building and I'll expand it into a concrete roadmap.${attachmentNote}`,
    };
  }

  // Friendly greeting or general chat
  if (
    lower === "hi" ||
    lower === "hello" ||
    lower === "hey" ||
    lower.startsWith("hi ") ||
    lower.startsWith("hello ")
  ) {
    return {
      reasoningSteps,
      reply: `Hey${name ? ` **${name}**` : ""}! Welcome back to NovaChat.${
        profile?.role ? ` I see you're set up as a **${profile.role}**` : ""
      }${profile?.location ? ` based in **${profile.location}**` : ""}${
        profile?.role || profile?.location ? "." : ""
      }\n\nEverything is configured with **${body.model ?? settings?.preferences.defaultModel}** in **${style}** mode. What would you like to work on today?\n\n- Ask me to draft code, summarize notes, or brainstorm ideas\n- Type \`/\` in the prompt box for quick slash commands\n- Update your profile, memory, or API provider anytime in [Settings](/settings)`,
    };
  }

  const customNote =
    settings?.preferences.customInstructions && includeProfile
      ? `\n\n*Following your custom instructions from Settings.*`
      : "";

  const replyLead =
    style === "Concise"
      ? `${greeting}here's the short take on **"${prompt.slice(0, 70)}${prompt.length > 70 ? "…" : ""}"**:`
      : `${greeting}I've got your request: **"${prompt.slice(0, 90)}${prompt.length > 90 ? "…" : ""}"**.`;

  return {
    reasoningSteps,
    reply: `${replyLead}\n\nI'm currently running in **Built-in Smart Assistant** mode (no API key needed), so I'm demonstrating the full chat, reasoning trace, slash commands, voice recorder, context meter, and persistent user profile experience right in your browser.\n\n**Next steps you can try:**\n- Ask *"What do you know about me?"* to see your saved profile & memories injected live\n- Open [Settings](/settings) to store your personal info, custom instructions, or connect a live **OpenAI / Anthropic / Gemini** API key\n- Try the \`/\` menu, drag-and-drop file chips, or the voice waveform button in the top bar${customNote}${attachmentNote}`,
  };
}

function buildOpenAICompatiblePayload(
  body: ChatRequestBody,
  systemPrompt: string,
  stream: boolean,
  includeReasoningEffort: boolean
) {
  const api = body.settings!.api;
  const model =
    body.model?.trim() || api.customModelId?.trim() || "gpt-4o-mini";
  const maxTokens =
    typeof api.maxTokens === "number" && api.maxTokens > 0
      ? Math.round(api.maxTokens)
      : 2048;
  const temperature =
    typeof api.temperature === "number" ? api.temperature : 1;
  const topP = typeof api.topP === "number" ? api.topP : 1;

  const payload: Record<string, unknown> = {
    model,
    temperature,
    top_p: topP,
    max_tokens: maxTokens,
    stream,
    messages: [
      { role: "system", content: systemPrompt },
      ...body.messages.map((m) => ({ role: m.role, content: m.content })),
    ],
  };

  if (
    includeReasoningEffort &&
    api.sendReasoningEffort !== false &&
    body.effort
  ) {
    payload.reasoning_effort = body.effort.toLowerCase();
  }

  return { payload, model };
}

async function fetchOpenAICompatible(
  body: ChatRequestBody,
  systemPrompt: string,
  stream: boolean,
  signal: AbortSignal
): Promise<{ res: Response; modelUsed: string }> {
  const api = body.settings!.api;
  const baseUrl = (api.baseUrl?.trim() || "https://api.openai.com/v1").replace(
    /\/+$/,
    ""
  );
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: stream ? "text/event-stream" : "application/json",
  };
  if (api.apiKey.trim()) {
    headers.Authorization = `Bearer ${api.apiKey.trim()}`;
  }

  const first = buildOpenAICompatiblePayload(body, systemPrompt, stream, true);
  let res = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers,
    signal,
    body: JSON.stringify(first.payload),
  });

  // Model-agnostic fallback: if the upstream model rejects `reasoning_effort`,
  // retry cleanly once without it so non-reasoning models work out of the box.
  if (
    !res.ok &&
    (res.status === 400 || res.status === 422) &&
    "reasoning_effort" in first.payload
  ) {
    const errText = await res.clone().text().catch(() => "");
    if (/reasoning_effort|unknown|unrecognized|extra|not supported/i.test(errText)) {
      const retry = buildOpenAICompatiblePayload(
        body,
        systemPrompt,
        stream,
        false
      );
      res = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers,
        signal,
        body: JSON.stringify(retry.payload),
      });
    }
  }

  return { res, modelUsed: first.model };
}

async function callOpenAI(
  body: ChatRequestBody,
  systemPrompt: string,
  signal: AbortSignal
): Promise<{ reply: string; reasoning?: string; modelUsed: string }> {
  const { res, modelUsed } = await fetchOpenAICompatible(
    body,
    systemPrompt,
    false,
    signal
  );
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error?.message || `API error (${res.status})`);
  }
  const msg = data.choices?.[0]?.message;
  const reasoning =
    typeof msg?.reasoning_content === "string"
      ? msg.reasoning_content.trim()
      : typeof msg?.reasoning === "string"
        ? msg.reasoning.trim()
        : undefined;
  const content = typeof msg?.content === "string" ? msg.content.trim() : "";
  return {
    reply: content || reasoning || "No response returned.",
    reasoning: content && reasoning ? reasoning : undefined,
    modelUsed: data.model || modelUsed,
  };
}

function createOpenAISSEStream(
  upstream: Response,
  provider: string,
  initialModel: string
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  const emit = (
    controller: ReadableStreamDefaultController<Uint8Array>,
    event: Record<string, unknown>
  ) => {
    controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
  };

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      let modelSent = initialModel;
      emit(controller, { type: "meta", provider, modelUsed: modelSent });

      try {
        const contentType = upstream.headers.get("content-type") || "";
        // Graceful fallback if upstream returned JSON despite `stream: true`
        if (contentType.includes("application/json")) {
          const data = (await upstream.json()) as {
            model?: string;
            choices?: {
              message?: {
                content?: string;
                reasoning_content?: string;
                reasoning?: string;
              };
            }[];
          };
          if (data.model && data.model !== modelSent) {
            modelSent = data.model;
            emit(controller, { type: "meta", provider, modelUsed: modelSent });
          }
          const msg = data.choices?.[0]?.message;
          const reasoning = msg?.reasoning_content || msg?.reasoning || "";
          const content = msg?.content || "";
          if (reasoning) emit(controller, { type: "reasoning", delta: reasoning });
          if (content) emit(controller, { type: "content", delta: content });
          emit(controller, { type: "done" });
          controller.close();
          return;
        }

        const reader = upstream.body?.getReader();
        if (!reader) {
          emit(controller, { type: "error", message: "Empty response stream." });
          controller.close();
          return;
        }

        let buffer = "";
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() ?? "";

          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line || line.startsWith(":") || !line.startsWith("data:")) {
              continue;
            }
            const payload = line.slice(5).trim();
            if (!payload || payload === "[DONE]") {
              continue;
            }
            try {
              const parsed = JSON.parse(payload) as {
                model?: string;
                error?: { message?: string };
                choices?: {
                  delta?: {
                    content?: string | null;
                    reasoning_content?: string | null;
                    reasoning?: string | null;
                  };
                  message?: {
                    content?: string | null;
                    reasoning_content?: string | null;
                  };
                }[];
              };
              if (parsed.error?.message) {
                emit(controller, {
                  type: "error",
                  message: parsed.error.message,
                });
                continue;
              }
              if (parsed.model && parsed.model !== modelSent) {
                modelSent = parsed.model;
                emit(controller, {
                  type: "meta",
                  provider,
                  modelUsed: modelSent,
                });
              }
              const choice = parsed.choices?.[0];
              const delta = choice?.delta ?? choice?.message;
              const reasoningDelta =
                delta?.reasoning_content ??
                (choice?.delta?.reasoning ?? null);
              if (typeof reasoningDelta === "string" && reasoningDelta.length > 0) {
                emit(controller, { type: "reasoning", delta: reasoningDelta });
              }
              if (
                typeof delta?.content === "string" &&
                delta.content.length > 0
              ) {
                emit(controller, { type: "content", delta: delta.content });
              }
            } catch {
              // Ignore partial/non-JSON keepalive frames
            }
          }
        }

        emit(controller, { type: "done" });
        controller.close();
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Stream interrupted.";
        emit(controller, { type: "error", message });
        controller.close();
      }
    },
  });
}

async function callAnthropic(
  body: ChatRequestBody,
  systemPrompt: string
): Promise<{ reply: string; modelUsed: string }> {
  const api = body.settings!.api;
  const model =
    body.model?.trim() || api.customModelId?.trim() || "claude-sonnet-4-20250514";
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": api.apiKey.trim(),
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model,
      max_tokens: 1024,
      system: systemPrompt,
      messages: body.messages.map((m) => ({ role: m.role, content: m.content })),
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(
      data?.error?.message || `Anthropic API error (${res.status})`
    );
  }
  const textBlock = data.content?.find((b: { type: string }) => b.type === "text");
  return {
    reply: textBlock?.text || "No response returned.",
    modelUsed: model,
  };
}

async function callGemini(
  body: ChatRequestBody,
  systemPrompt: string
): Promise<{ reply: string; modelUsed: string }> {
  const api = body.settings!.api;
  const model =
    body.model?.trim() || api.customModelId?.trim() || "gemini-2.5-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(api.apiKey.trim())}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: systemPrompt }] },
      contents: body.messages.map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      })),
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error?.message || `Gemini API error (${res.status})`);
  }
  return {
    reply:
      data.candidates?.[0]?.content?.parts?.[0]?.text || "No response returned.",
    modelUsed: model,
  };
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as ChatRequestBody;
    const api = body.settings?.api;
    const provider = api?.provider ?? "builtin";
    const ready = api ? isProviderReady(api) : false;

    // Use real provider when configured
    if (provider !== "builtin" && ready) {
      const systemPrompt = buildSystemPrompt(
        body.settings,
        body.memories,
        body.command
      );

      // Live SSE streaming for ANY OpenAI-compatible model (NVIDIA Build, OpenAI, OpenRouter, Groq, Ollama…)
      if (provider === "openai" && api?.stream !== false) {
        const { res: upstream, modelUsed } = await fetchOpenAICompatible(
          body,
          systemPrompt,
          true,
          request.signal
        );
        if (!upstream.ok) {
          const errText = await upstream.text().catch(() => "");
          let message = `API error (${upstream.status})`;
          try {
            const parsed = JSON.parse(errText) as {
              error?: { message?: string };
              detail?: string;
            };
            message = parsed?.error?.message || parsed?.detail || message;
          } catch {
            if (errText && errText.length < 240) message = errText;
          }
          return NextResponse.json({ error: message }, { status: upstream.status });
        }

        return new Response(
          createOpenAISSEStream(upstream, provider, modelUsed),
          {
            headers: {
              "Content-Type": "text/event-stream; charset=utf-8",
              "Cache-Control": "no-cache, no-transform",
              Connection: "keep-alive",
            },
          }
        );
      }

      let reply = "";
      let realReasoning: string | undefined;
      let modelUsed =
        body.model?.trim() || body.settings?.api.customModelId?.trim() || "";
      if (provider === "openai") {
        const result = await callOpenAI(body, systemPrompt, request.signal);
        reply = result.reply;
        realReasoning = result.reasoning;
        modelUsed = result.modelUsed;
      } else if (provider === "anthropic") {
        const result = await callAnthropic(body, systemPrompt);
        reply = result.reply;
        modelUsed = result.modelUsed;
      } else if (provider === "gemini") {
        const result = await callGemini(body, systemPrompt);
        reply = result.reply;
        modelUsed = result.modelUsed;
      }
      const reasoningSteps: ReasoningStep[] = realReasoning
        ? [{ id: "r-model", kind: "thought", text: realReasoning }]
        : generateBuiltinReasoning(
            body.messages.at(-1)?.content ?? "",
            body.effort ?? null,
            body.settings,
            body.memories,
            body.command
          );
      return NextResponse.json({
        reply,
        provider,
        modelUsed,
        reasoningSteps,
      });
    }

    // Built-in smart assistant fallback (no key required)
    const result = generateBuiltinReply(body);
    return NextResponse.json({
      reply: result.reply,
      provider: "builtin",
      reasoningSteps: result.reasoningSteps,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to generate a response.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
