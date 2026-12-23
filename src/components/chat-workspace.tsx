"use client";

import {
  AlignLeft,
  ArrowDown,
  Check,
  Code2,
  Copy,
  Database,
  FileText,
  Lightbulb,
  Menu,
  Mic,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  Settings,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  UserCircle2,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "@/components/app-provider";
import { ChatSidebar } from "@/components/chat-sidebar";
import { SourceReference } from "@/components/knowledge-base/source-reference";
import AIComposer, {
  type ComposerModel,
  type ComposerSource,
  type ComposerStatus,
} from "@/components/kokonutui/ai-composer";
import AIContextMeter, {
  type ContextSegment,
} from "@/components/kokonutui/ai-context-meter";
import AIReasoning, {
  type ReasoningStep,
} from "@/components/kokonutui/ai-reasoning";
import AITextLoading from "@/components/kokonutui/ai-text-loading";
import AIVoice from "@/components/kokonutui/ai-voice";
import { MarkdownContent } from "@/components/markdown-content";
import { ThemeToggle } from "@/components/theme-toggle";
import { UserAvatar } from "@/components/user-avatar";
import {
  fetchRagDocuments,
  fetchRagHealth,
  type RagDocument,
  type RagSourceCitation,
  uploadRagPdf,
} from "@/lib/rag/local-rag-client";
import {
  buildProfileSummaryText,
  createId,
  estimateTokens,
  formatBytes,
  getDisplayName,
} from "@/lib/storage";
import {
  type ChatMessage,
  DEFAULT_LOCAL_RAG_MODEL,
  getActiveModelId,
  getAvailableChatModels,
  getProviderDisplayName,
  isProviderReady,
  LOCAL_OLLAMA_MODELS,
  type MessageFeedback,
} from "@/lib/types";
import { cn } from "@/lib/utils";

const STARTER_SUGGESTIONS = [
  {
    label: "What do you know about me?",
    prompt: "What do you know about me from my profile settings and memories?",
    icon: UserCircle2,
    tint: "text-indigo-600 dark:text-indigo-400",
  },
  {
    label: "Write a clean React hook",
    prompt: "Write a reusable TypeScript React hook with proper error handling",
    icon: Code2,
    tint: "text-emerald-600 dark:text-emerald-400",
  },
  {
    label: "Brainstorm app features",
    prompt: "Brainstorm standout features for an AI workspace app",
    icon: Lightbulb,
    tint: "text-amber-600 dark:text-amber-400",
  },
  {
    label: "Summarize meeting notes",
    prompt: "Summarize key decisions and action items clearly",
    icon: AlignLeft,
    tint: "text-sky-600 dark:text-sky-400",
  },
];

const CONTEXT_LIMIT = 128_000;

function MessageActions({
  content,
  feedback,
  onFeedback,
  onRetry,
}: {
  content: string;
  feedback?: MessageFeedback;
  onFeedback: (value: MessageFeedback) => void;
  onRetry: () => void;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore
    }
  };

  const btnClass =
    "flex size-7 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-zinc-200/70 hover:text-zinc-800 dark:text-zinc-500 dark:hover:bg-white/[0.08] dark:hover:text-zinc-100";

  return (
    <div className="mt-2 flex items-center gap-0.5">
      <button
        aria-label={copied ? "Copied" : "Copy reply"}
        className={btnClass}
        onClick={handleCopy}
        title="Copy"
        type="button"
      >
        {copied ? (
          <Check className="size-3.5 text-emerald-600 dark:text-emerald-400" />
        ) : (
          <Copy className="size-3.5" />
        )}
      </button>
      <button
        aria-label="Thumbs up"
        className={cn(
          btnClass,
          feedback === "up" &&
            "bg-emerald-500/10 text-emerald-600 dark:bg-emerald-400/15 dark:text-emerald-400"
        )}
        onClick={() => onFeedback(feedback === "up" ? null : "up")}
        title="Helpful"
        type="button"
      >
        <ThumbsUp className="size-3.5" />
      </button>
      <button
        aria-label="Thumbs down"
        className={cn(
          btnClass,
          feedback === "down" &&
            "bg-rose-500/10 text-rose-600 dark:bg-rose-400/15 dark:text-rose-400"
        )}
        onClick={() => onFeedback(feedback === "down" ? null : "down")}
        title="Not helpful"
        type="button"
      >
        <ThumbsDown className="size-3.5" />
      </button>
      <button
        aria-label="Retry reply"
        className={btnClass}
        onClick={onRetry}
        title="Regenerate"
        type="button"
      >
        <RotateCcw className="size-3.5" />
      </button>
    </div>
  );
}

export function ChatWorkspace() {
  const {
    hydrated,
    settings,
    updateSettings,
    memories,
    activeConversation,
    activeConversationId,
    createConversation,
    appendMessage,
    updateMessage,
    setMessageFeedback,
    compactConversation,
    toast,
  } = useApp();

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [isResponding, setIsResponding] = useState(false);
  const [composerStatus, setComposerStatus] =
    useState<ComposerStatus>("ready");
  const [chatMode, setChatMode] = useState<"cloud" | "local-rag">("cloud");
  const [ragDocs, setRagDocs] = useState<RagDocument[]>([]);
  const [ragOnline, setRagOnline] = useState<boolean>(false);
  const [localModels, setLocalModels] = useState<ComposerModel[]>(
    LOCAL_OLLAMA_MODELS.map((m) => ({
      name: m.name,
      description: m.description,
    }))
  );
  const [preselectedDocId, setPreselectedDocId] = useState<string | null>(null);
  const [showScrollPill, setShowScrollPill] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const loadKnowledgeBaseState = useCallback(async () => {
    try {
      const [docs, health] = await Promise.all([
        fetchRagDocuments().catch(() => [] as RagDocument[]),
        fetchRagHealth(),
      ]);
      setRagDocs(docs);
      const isUp = health.status === "ok" || health.status === "degraded";
      setRagOnline(isUp);
      if (health.ollama?.models?.length) {
        const embedName = (health.ollama.embed_model || "nomic-embed-text")
          .split(":")[0]
          .toLowerCase();
        const chatOnly = health.ollama.models.filter(
          (name) => !name.toLowerCase().includes(embedName)
        );
        if (chatOnly.length > 0) {
          setLocalModels(
            chatOnly.map((name) => ({
              name,
              description: "Local Ollama model (100% offline)",
            }))
          );
        }
      }
    } catch {
      setRagOnline(false);
    }
  }, []);

  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      void loadKnowledgeBaseState();
      const params = new URLSearchParams(window.location.search);
      if (params.get("rag") === "1") {
        setChatMode("local-rag");
      }
      const docParam = params.get("doc");
      if (docParam) {
        setPreselectedDocId(docParam);
        setChatMode("local-rag");
      }
    });
    return () => window.cancelAnimationFrame(id);
  }, [loadKnowledgeBaseState]);

  const messages = useMemo(
    () => activeConversation?.messages ?? [],
    [activeConversation]
  );
  const displayName = getDisplayName(settings.profile);
  const compactDensity = settings.preferences.fontDensity === "compact";
  const activeModelId = useMemo(() => getActiveModelId(settings), [settings]);
  const availableModels = useMemo(
    () => getAvailableChatModels(settings),
    [settings]
  );
  const composerModels = useMemo<ComposerModel[]>(() => {
    if (chatMode === "local-rag") {
      return localModels;
    }
    return availableModels.map((m) => ({
      name: m.name,
      description: m.description,
    }));
  }, [chatMode, localModels, availableModels]);
  const composerDefaultModel = useMemo(() => {
    if (chatMode === "local-rag") {
      return (
        localModels.find((m) => m.name === DEFAULT_LOCAL_RAG_MODEL)?.name ||
        localModels[0]?.name ||
        DEFAULT_LOCAL_RAG_MODEL
      );
    }
    return activeModelId;
  }, [chatMode, localModels, activeModelId]);
  const composerSources = useMemo<ComposerSource[]>(() => {
    return ragDocs
      .filter((d) => d.status === "ready")
      .map((doc) => ({
        id: doc.document_id,
        label: doc.filename,
        kind: "doc" as const,
        detail: `${doc.page_count} pages · ${doc.chunk_count} chunks`,
        tokens: doc.estimated_tokens,
      }));
  }, [ragDocs]);
  const preselectedComposerDefault = useMemo(() => {
    if (!preselectedDocId) return "";
    const match = ragDocs.find((d) => d.document_id === preselectedDocId);
    return match ? `@${match.filename} ` : "";
  }, [preselectedDocId, ragDocs]);
  const providerDisplayName = useMemo(
    () => getProviderDisplayName(settings.api),
    [settings.api]
  );

  const handleModelChange = useCallback(
    (nextModel: string) => {
      if (chatMode === "local-rag") return;
      if (isProviderReady(settings.api)) {
        updateSettings({
          ...settings,
          api: { ...settings.api, customModelId: nextModel },
        });
      } else {
        updateSettings({
          ...settings,
          preferences: { ...settings.preferences, defaultModel: nextModel },
        });
      }
    },
    [chatMode, settings, updateSettings]
  );

  const scrollToBottom = useCallback((behavior: ScrollBehavior = "smooth") => {
    bottomRef.current?.scrollIntoView({ behavior, block: "end" });
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onScroll = () => {
      const distanceFromBottom =
        el.scrollHeight - el.scrollTop - el.clientHeight;
      setShowScrollPill(distanceFromBottom > 120);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!showScrollPill) {
      scrollToBottom("smooth");
    }
  }, [messages.length, isResponding, showScrollPill, scrollToBottom]);

  // Live context window segments for @kokonutui/ai-context-meter
  const contextSegments = useMemo<ContextSegment[]>(() => {
    const systemTokens = 820;
    const profileText = settings.preferences.includeProfileInContext
      ? buildProfileSummaryText(settings)
      : "";
    const memoryText = settings.preferences.includeProfileInContext
      ? memories.map((m) => m.text).join("\n")
      : "";
    const profileTokens = estimateTokens(profileText) + estimateTokens(memoryText);
    const chatTokens = messages.reduce(
      (sum, m) => sum + estimateTokens(m.content),
      0
    );
    const ragTokens = messages.reduce(
      (sum, m) => sum + (m.contextTokens ?? 0),
      0
    );
    const summaryTokens = activeConversation?.compactedSummary
      ? estimateTokens(activeConversation.compactedSummary)
      : 0;

    return [
      {
        id: "system",
        label: "System prompt",
        tokens: systemTokens,
        color: "bg-zinc-400 dark:bg-zinc-500",
      },
      ...(ragTokens > 0
        ? [
            {
              id: "rag",
              label: "Retrieved PDF context",
              tokens: ragTokens,
              color: "bg-sky-500 dark:bg-sky-400",
            },
          ]
        : []),
      ...(profileTokens > 0 && chatMode !== "local-rag"
        ? [
            {
              id: "profile",
              label: "Profile & memory",
              tokens: profileTokens,
              color: "bg-indigo-500 dark:bg-indigo-400",
            },
          ]
        : []),
      ...(summaryTokens > 0
        ? [
            {
              id: "summary",
              label: "Compacted summary",
              tokens: summaryTokens,
              color: "bg-amber-500 dark:bg-amber-400",
            },
          ]
        : []),
      {
        id: "messages",
        label: "Messages",
        tokens: chatTokens,
        color: "bg-emerald-500 dark:bg-emerald-400",
      },
    ];
  }, [settings, memories, messages, activeConversation, chatMode]);

  const sendMessage = useCallback(
    async (
      rawText: string,
      options?: {
        model?: string;
        effort?: string | null;
        files?: File[];
        sources?: ComposerSource[];
        signal?: AbortSignal;
        isVoice?: boolean;
        voiceDuration?: number;
      }
    ) => {
      const text = rawText.trim();
      if (!text && (!options?.files || options.files.length === 0)) return;

      const isLocalRag = chatMode === "local-rag";
      const model = options?.model ?? composerDefaultModel;
      if (!isLocalRag && options?.model && options.model !== activeModelId) {
        handleModelChange(options.model);
      }
      const effort =
        options?.effort !== undefined
          ? options.effort
          : settings.preferences.defaultEffort;
      const attachments = (options?.files ?? []).map((f) => ({
        id: createId("file"),
        name: f.name,
        size: f.size,
        type: f.type || "file",
      }));

      // Ensure we have an active conversation
      const targetConvo = activeConversationId
        ? activeConversation
        : createConversation(text || attachments[0]?.name || "New chat");
      const convoId = targetConvo?.id ?? activeConversationId!;

      const userMsg: ChatMessage = {
        id: createId("u"),
        role: "user",
        content:
          text ||
          `Sent ${attachments.length} attachment${attachments.length > 1 ? "s" : ""}.`,
        createdAt: new Date().toISOString(),
        model,
        effort: isLocalRag ? null : effort,
        mode: isLocalRag ? "local-rag" : "cloud",
        attachments: attachments.length > 0 ? attachments : undefined,
        isVoice: options?.isVoice,
        voiceDuration: options?.voiceDuration,
      };

      const assistantId = createId("a");
      const assistantPlaceholder: ChatMessage = {
        id: assistantId,
        role: "assistant",
        content: "",
        createdAt: new Date().toISOString(),
        model,
        effort: isLocalRag ? null : effort,
        mode: isLocalRag ? "local-rag" : "cloud",
      };

      appendMessage(convoId, userMsg);
      appendMessage(convoId, assistantPlaceholder);
      setIsResponding(true);
      setComposerStatus("submitted");
      setShowScrollPill(false);

      const controller = new AbortController();
      abortRef.current = controller;

      // Link external abort signal from @kokonutui/ai-composer Stop button
      if (options?.signal) {
        if (options.signal.aborted) {
          controller.abort();
        } else {
          options.signal.addEventListener("abort", () => controller.abort(), {
            once: true,
          });
        }
      }

      const historyPayload = [
        ...(targetConvo?.messages ?? []).map((m) => ({
          role: m.role,
          content: m.content,
        })),
        { role: "user" as const, content: userMsg.content },
      ];

      const startedAt = Date.now();

      // Strictly Local RAG branch — NEVER falls back to any external cloud API
      if (isLocalRag) {
        try {
          const docIdSet = new Set<string>(
            (options?.sources ?? []).map((s) => s.id)
          );

          // Any PDF attached directly in AIComposer during Local RAG mode is
          // permanently indexed in the local Knowledge Base (never localStorage).
          if (options?.files && options.files.length > 0) {
            for (const file of options.files) {
              if (!file.name.toLowerCase().endsWith(".pdf")) {
                throw new Error(
                  `"${file.name}" is not a PDF. Local RAG indexes .pdf files.`
                );
              }
              updateMessage(convoId, assistantId, (msg) => ({
                ...msg,
                reasoningSteps: [
                  {
                    id: "rag-upload",
                    kind: "read",
                    text: `Indexing ${file.name} locally into ChromaDB…`,
                  },
                ],
              }));
              const uploaded = await uploadRagPdf(file);
              if (uploaded.document.status === "ready") {
                docIdSet.add(uploaded.document.document_id);
              }
              toast(uploaded.message, uploaded.duplicate ? "info" : "success");
            }
            void loadKnowledgeBaseState();
          }

          setComposerStatus("streaming");
          const scopedDocIds = Array.from(docIdSet);
          const res = await fetch("/api/rag/query", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: JSON.stringify({
              question: userMsg.content,
              top_k: 5,
              document_ids: scopedDocIds.length > 0 ? scopedDocIds : null,
              chat_model: model,
              stream: true,
              history: historyPayload.slice(-5, -1),
            }),
          });

          const contentType = res.headers.get("content-type") ?? "";
          if (!res.ok) {
            const errData = (await res.json().catch(() => ({}))) as {
              error?: string;
              detail?: string;
            };
            throw new Error(
              errData.error ||
                errData.detail ||
                `Local RAG error (HTTP ${res.status})`
            );
          }

          if (contentType.includes("text/event-stream")) {
            const reader = res.body?.getReader();
            if (!reader) throw new Error("Empty Local RAG response stream.");
            const decoder = new TextDecoder();
            let buffer = "";
            let streamedContent = "";
            let citations: RagSourceCitation[] = [];
            let contextTokens = 0;
            let safeSteps: ReasoningStep[] = [];
            let usedModel = model;
            let streamError = "";

            while (true) {
              if (controller.signal.aborted) {
                await reader.cancel().catch(() => undefined);
                break;
              }
              const { done, value } = await reader.read();
              if (done) break;
              buffer += decoder.decode(value, { stream: true });

              const lines = buffer.split(/\r?\n/);
              buffer = lines.pop() ?? "";
              for (const rawLine of lines) {
                const line = rawLine.trim();
                if (!line.startsWith("data:")) continue;
                const payload = line.slice(5).trim();
                if (!payload) continue;
                try {
                  const evt = JSON.parse(payload) as {
                    type?: string;
                    delta?: string;
                    message?: string;
                    chat_model?: string;
                    citations?: RagSourceCitation[];
                    context_tokens?: number;
                    steps?: ReasoningStep[];
                  };
                  if (evt.type === "meta") {
                    usedModel = evt.chat_model || model;
                    citations = evt.citations ?? [];
                    contextTokens = evt.context_tokens ?? 0;
                    safeSteps = evt.steps ?? [];
                    const elapsed = Math.max(
                      1,
                      Math.round((Date.now() - startedAt) / 1000)
                    );
                    updateMessage(convoId, assistantId, (msg) => ({
                      ...msg,
                      model: usedModel,
                      citations,
                      contextTokens,
                      reasoningSteps: safeSteps,
                      reasoningSeconds: elapsed,
                    }));
                  } else if (evt.type === "content" && evt.delta) {
                    streamedContent += evt.delta;
                    const snap = streamedContent;
                    updateMessage(convoId, assistantId, (msg) => ({
                      ...msg,
                      content: snap,
                    }));
                  } else if (evt.type === "error" && evt.message) {
                    streamError = evt.message;
                  }
                } catch {
                  // Ignore keepalive chunks
                }
              }
            }

            if (streamError && !streamedContent) {
              throw new Error(streamError);
            }

            if (!controller.signal.aborted) {
              const finalSeconds = Math.max(
                1,
                Math.round((Date.now() - startedAt) / 1000)
              );
              updateMessage(convoId, assistantId, (msg) => ({
                ...msg,
                model: usedModel,
                content:
                  streamedContent.trim() ||
                  "No answer was generated from the local model.",
                citations,
                contextTokens,
                reasoningSteps: safeSteps,
                reasoningSeconds: finalSeconds,
              }));
            }
          } else {
            const data = (await res.json()) as {
              answer: string;
              citations: RagSourceCitation[];
              chat_model: string;
              context_tokens: number;
              steps: ReasoningStep[];
            };
            updateMessage(convoId, assistantId, (msg) => ({
              ...msg,
              model: data.chat_model || model,
              content: data.answer,
              citations: data.citations,
              contextTokens: data.context_tokens,
              reasoningSteps: data.steps,
              reasoningSeconds: Math.max(
                1,
                Math.round((Date.now() - startedAt) / 1000)
              ),
            }));
          }
          setComposerStatus("ready");
        } catch (err) {
          if (controller.signal.aborted) {
            updateMessage(convoId, assistantId, (msg) => ({
              ...msg,
              content: msg.content || "*Local RAG response stopped.*",
            }));
            setComposerStatus("ready");
          } else {
            const message =
              err instanceof Error
                ? err.message
                : "Local RAG query failed. Ensure Ollama and FastAPI are running.";
            updateMessage(convoId, assistantId, (msg) => ({
              ...msg,
              content: message,
              error: true,
            }));
            setComposerStatus("ready");
          }
        } finally {
          setIsResponding(false);
          abortRef.current = null;
        }
        return;
      }

      try {
        // Brief realistic delay when running built-in mode so loading + reasoning shimmer shines
        setComposerStatus("streaming");
        const apiPromise = fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            messages: historyPayload,
            model,
            effort,
            attachments: attachments.map(({ name, size, type }) => ({
              name,
              size,
              type,
            })),
            settings,
            memories,
          }),
        });

        const [res] = await Promise.all([
          apiPromise,
          settings.api.provider === "builtin"
            ? new Promise((resolve) => setTimeout(resolve, 650))
            : Promise.resolve(),
        ]);

        const contentType = res.headers.get("content-type") ?? "";

        // Live Server-Sent Events (SSE) stream from /api/chat
        if (res.ok && contentType.includes("text/event-stream")) {
          const reader = res.body?.getReader();
          if (!reader) {
            throw new Error("Empty response stream.");
          }
          const decoder = new TextDecoder();
          let buffer = "";
          let resolvedModel = model;
          let streamedContent = "";
          let streamedReasoning = "";
          let streamError = "";

          while (true) {
            if (controller.signal.aborted) {
              await reader.cancel().catch(() => undefined);
              break;
            }
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });

            const lines = buffer.split(/\r?\n/);
            buffer = lines.pop() ?? "";

            for (const rawLine of lines) {
              const line = rawLine.trim();
              if (!line.startsWith("data:")) continue;
              const payload = line.slice(5).trim();
              if (!payload) continue;
              try {
                const evt = JSON.parse(payload) as {
                  type?: string;
                  delta?: string;
                  message?: string;
                  modelUsed?: string;
                };
                if (evt.type === "meta" && evt.modelUsed) {
                  resolvedModel = evt.modelUsed;
                  updateMessage(convoId, assistantId, (msg) => ({
                    ...msg,
                    model: resolvedModel,
                  }));
                } else if (evt.type === "reasoning" && evt.delta) {
                  streamedReasoning += evt.delta;
                  const elapsed = Math.max(
                    1,
                    Math.round((Date.now() - startedAt) / 1000)
                  );
                  const currentReasoning = streamedReasoning;
                  updateMessage(convoId, assistantId, (msg) => ({
                    ...msg,
                    model: resolvedModel,
                    reasoningSeconds: elapsed,
                    reasoningSteps: [
                      {
                        id: "r-model",
                        kind: "thought",
                        text: currentReasoning,
                      },
                    ],
                  }));
                } else if (evt.type === "content" && evt.delta) {
                  streamedContent += evt.delta;
                  const currentContent = streamedContent;
                  const elapsed = Math.max(
                    1,
                    Math.round((Date.now() - startedAt) / 1000)
                  );
                  updateMessage(convoId, assistantId, (msg) => ({
                    ...msg,
                    model: resolvedModel,
                    content: currentContent,
                    reasoningSeconds: streamedReasoning
                      ? msg.reasoningSeconds ?? elapsed
                      : msg.reasoningSeconds,
                  }));
                } else if (evt.type === "error" && evt.message) {
                  streamError = evt.message;
                }
              } catch {
                // Ignore malformed SSE keepalive frames
              }
            }
          }

          if (streamError && !streamedContent) {
            throw new Error(streamError);
          }

          if (!controller.signal.aborted) {
            const finalSeconds = Math.max(
              1,
              Math.round((Date.now() - startedAt) / 1000)
            );
            updateMessage(convoId, assistantId, (msg) => ({
              ...msg,
              model: resolvedModel,
              content:
                streamedContent.trim() ||
                streamedReasoning.trim() ||
                "No response returned.",
              reasoningSteps:
                streamedContent.trim() && streamedReasoning.trim()
                  ? [
                      {
                        id: "r-model",
                        kind: "thought",
                        text: streamedReasoning.trim(),
                      },
                    ]
                  : msg.reasoningSteps,
              reasoningSeconds: finalSeconds,
            }));
          }
          return;
        }

        const data = (await res.json()) as {
          reply?: string;
          error?: string;
          modelUsed?: string;
          reasoningSteps?: ReasoningStep[];
        };

        if (!res.ok) {
          throw new Error(data.error || `Request failed (${res.status})`);
        }

        const fullReply = data.reply ?? "No response returned.";
        const resolvedModel = data.modelUsed || model;
        const reasoningSteps = data.reasoningSteps ?? [];
        const reasoningSeconds = Math.max(
          1,
          Math.round((Date.now() - startedAt) / 1000)
        );

        // Reveal reasoning first if present
        if (reasoningSteps.length > 0 && settings.preferences.showReasoning) {
          updateMessage(convoId, assistantId, (msg) => ({
            ...msg,
            model: resolvedModel,
            reasoningSteps,
            reasoningSeconds,
          }));
        }

        // Smooth word-by-word streaming reveal
        const chunks = fullReply.match(/\S+\s*/g) ?? [fullReply];
        let built = "";
        const chunkSize = Math.max(2, Math.ceil(chunks.length / 26));
        for (let i = 0; i < chunks.length; i += chunkSize) {
          if (controller.signal.aborted) break;
          built += chunks.slice(i, i + chunkSize).join("");
          updateMessage(convoId, assistantId, (msg) => ({
            ...msg,
            model: resolvedModel,
            content: built,
          }));
          await new Promise((resolve) => setTimeout(resolve, 26));
        }

        if (!controller.signal.aborted) {
          updateMessage(convoId, assistantId, (msg) => ({
            ...msg,
            model: resolvedModel,
            content: fullReply,
            reasoningSteps,
            reasoningSeconds,
          }));
        }
      } catch (err) {
        if (controller.signal.aborted) {
          updateMessage(convoId, assistantId, (msg) => ({
            ...msg,
            content: msg.content || "*Response stopped.*",
          }));
        } else {
          const message =
            err instanceof Error
              ? err.message
              : "Something went wrong while generating a reply.";
          updateMessage(convoId, assistantId, (msg) => ({
            ...msg,
            content: message,
            error: true,
          }));
        }
      } finally {
        setIsResponding(false);
        setComposerStatus("ready");
        abortRef.current = null;
      }
    },
    [
      activeConversation,
      activeConversationId,
      activeModelId,
      appendMessage,
      chatMode,
      composerDefaultModel,
      createConversation,
      handleModelChange,
      loadKnowledgeBaseState,
      memories,
      settings,
      toast,
      updateMessage,
    ]
  );

  const handleStop = useCallback(() => {
    abortRef.current?.abort();
    setIsResponding(false);
    setComposerStatus("ready");
  }, []);

  const handleRetry = useCallback(
    (assistantMessageId: string) => {
      if (!activeConversation) return;
      const idx = activeConversation.messages.findIndex(
        (m) => m.id === assistantMessageId
      );
      if (idx <= 0) return;
      const prevUser = [...activeConversation.messages.slice(0, idx)]
        .reverse()
        .find((m) => m.role === "user");
      if (prevUser) {
        void sendMessage(prevUser.content, {
          model: prevUser.model,
          effort: prevUser.effort,
        });
      }
    },
    [activeConversation, sendMessage]
  );

  const hasProfileInfo = Boolean(
    settings.profile.fullName ||
      settings.profile.displayName ||
      settings.profile.role ||
      settings.profile.bio
  );

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-white dark:bg-zinc-950">
      {/* Desktop Sidebar */}
      <AnimatePresence initial={false}>
        {sidebarOpen && (
          <motion.div
            animate={{ width: 268, opacity: 1 }}
            className="hidden h-full shrink-0 overflow-hidden lg:block"
            exit={{ width: 0, opacity: 0 }}
            initial={{ width: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
          >
            <ChatSidebar />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mobile Sidebar Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <>
            <motion.div
              animate={{ opacity: 1 }}
              className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[2px] lg:hidden"
              exit={{ opacity: 0 }}
              initial={{ opacity: 0 }}
              onClick={() => setMobileMenuOpen(false)}
            />
            <motion.div
              animate={{ x: 0 }}
              className="fixed inset-y-0 left-0 z-50 lg:hidden"
              exit={{ x: -280 }}
              initial={{ x: -280 }}
              transition={{ duration: 0.24, ease: [0.23, 1, 0.32, 1] }}
            >
              <ChatSidebar onCloseMobile={() => setMobileMenuOpen(false)} />
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Main Chat Panel */}
      <div className="relative flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-zinc-200/70 bg-white/80 px-3 backdrop-blur-md sm:px-4 dark:border-white/[0.06] dark:bg-zinc-950/80">
          <div className="flex min-w-0 items-center gap-2">
            <button
              aria-label="Open menu"
              className="flex size-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 lg:hidden dark:text-zinc-400 dark:hover:bg-white/[0.07] dark:hover:text-white"
              onClick={() => setMobileMenuOpen(true)}
              type="button"
            >
              <Menu className="size-4" />
            </button>
            <button
              aria-label={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
              className="hidden size-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 lg:flex dark:text-zinc-400 dark:hover:bg-white/[0.07] dark:hover:text-white"
              onClick={() => setSidebarOpen((v) => !v)}
              type="button"
            >
              {sidebarOpen ? (
                <PanelLeftClose className="size-4" />
              ) : (
                <PanelLeftOpen className="size-4" />
              )}
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-[13.5px] font-semibold text-zinc-900 dark:text-zinc-100">
                {activeConversation?.title || "New chat"}
              </h1>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {/* Explicit Cloud vs Local RAG mode toggle */}
            <div
              aria-label="Chat mode"
              className="flex items-center rounded-lg bg-zinc-100 p-0.5 ring-1 ring-zinc-200/80 dark:bg-white/[0.06] dark:ring-white/10"
              role="group"
            >
              <button
                className={cn(
                  "rounded-md px-2 py-1 text-[11.5px] font-medium transition-all",
                  chatMode === "cloud"
                    ? "bg-white text-zinc-900 shadow-xs dark:bg-zinc-900 dark:text-white"
                    : "text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
                )}
                onClick={() => setChatMode("cloud")}
                type="button"
              >
                Cloud
              </button>
              <button
                className={cn(
                  "inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] font-medium transition-all",
                  chatMode === "local-rag"
                    ? "bg-emerald-600 text-white shadow-xs dark:bg-emerald-500 dark:text-zinc-950"
                    : "text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
                )}
                onClick={() => {
                  setChatMode("local-rag");
                  void loadKnowledgeBaseState();
                }}
                type="button"
              >
                <Database className="size-3" />
                <span>Local RAG</span>
              </button>
            </div>

            {/* Kokonut UI AI Context Meter */}
            <div className="hidden md:block">
              <AIContextMeter
                limit={chatMode === "local-rag" ? 4096 : CONTEXT_LIMIT}
                model={composerDefaultModel}
                onCompact={
                  activeConversation && activeConversation.messages.length > 2
                    ? () => compactConversation(activeConversation.id)
                    : undefined
                }
                segments={contextSegments}
              />
            </div>

            {/* Voice input button */}
            <button
              aria-label="Open voice input"
              className={cn(
                "flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-medium text-zinc-600 ring-1 ring-zinc-200/80 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:ring-white/10 dark:hover:bg-white/[0.07] dark:hover:text-white",
                voiceOpen &&
                  "bg-indigo-500/10 text-indigo-600 ring-indigo-500/30 dark:bg-indigo-400/15 dark:text-indigo-300 dark:ring-indigo-400/30"
              )}
              onClick={() => setVoiceOpen(true)}
              type="button"
            >
              <Mic className="size-3.5" />
              <span className="hidden md:inline">Voice</span>
            </button>

            {/* Kokonut UI animated theme switch */}
            <ThemeToggle size="sm" />

            {/* Settings page shortcut */}
            <Link
              aria-label="User settings"
              className="flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-medium text-zinc-600 ring-1 ring-zinc-200/80 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:ring-white/10 dark:hover:bg-white/[0.07] dark:hover:text-white"
              href="/settings"
            >
              <Settings className="size-3.5" />
              <span className="hidden md:inline">Settings</span>
            </Link>
          </div>
        </header>

        {/* Scrollable Message Thread / Empty State */}
        <div
          className="relative min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-6"
          ref={scrollRef}
        >
          <div className="mx-auto flex w-full max-w-[780px] flex-col">
            {messages.length === 0 ? (
              <motion.div
                animate={{ opacity: 1, y: 0 }}
                className="flex min-h-[calc(100dvh-290px)] flex-col items-center justify-center py-8 text-center"
                initial={{ opacity: 0, y: 10 }}
                transition={{ duration: 0.32, ease: [0.23, 1, 0.32, 1] }}
              >
                <div className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-zinc-900 text-white shadow-[0_10px_30px_-10px_rgb(0_0_0/0.35)] dark:bg-white dark:text-zinc-900">
                  <Sparkles className="size-5" />
                </div>

                <h2 className="text-[26px] font-semibold tracking-tight text-zinc-900 sm:text-[30px] dark:text-zinc-50">
                  {hydrated && displayName
                    ? `What can I help with, ${displayName}?`
                    : "What can I help with?"}
                </h2>
                <p className="mt-2 max-w-[460px] text-[14px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                  {hasProfileInfo && settings.preferences.includeProfileInContext
                    ? `Personalized with your profile${settings.profile.role ? ` (${settings.profile.role})` : ""} and ${memories.length} saved memories. Type / for commands.`
                    : "Ask anything, attach files, record voice notes, or store your personal details in Settings for tailored replies."}
                </p>

                {/* Quick suggestion chips */}
                <div className="mt-7 grid w-full max-w-[600px] grid-cols-1 gap-2 sm:grid-cols-2">
                  {STARTER_SUGGESTIONS.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        className="group flex items-center gap-2.5 rounded-xl bg-zinc-50/90 px-3.5 py-2.5 text-left text-[13px] font-medium text-zinc-700 ring-1 ring-zinc-200/80 transition-all hover:bg-white hover:text-zinc-900 hover:shadow-[0_4px_16px_-6px_rgb(0_0_0/0.1)] hover:ring-zinc-300 dark:bg-white/[0.03] dark:text-zinc-300 dark:ring-white/[0.07] dark:hover:bg-white/[0.06] dark:hover:text-white"
                        key={item.label}
                        onClick={() => void sendMessage(item.prompt)}
                        type="button"
                      >
                        <Icon className={cn("size-4 shrink-0", item.tint)} />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Profile nudge if not filled yet */}
                {hydrated && !hasProfileInfo && (
                  <Link
                    className="mt-6 inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3.5 py-1.5 text-[12px] font-medium text-indigo-700 ring-1 ring-indigo-500/20 transition-colors hover:bg-indigo-100 dark:bg-indigo-500/10 dark:text-indigo-300 dark:ring-indigo-400/25 dark:hover:bg-indigo-500/20"
                    href="/settings"
                  >
                    <UserCircle2 className="size-3.5" />
                    <span>Add your profile & preferences in Settings</span>
                  </Link>
                )}
              </motion.div>
            ) : (
              <div className="space-y-6 pb-4">
                {activeConversation?.compactedSummary && (
                  <div className="rounded-xl bg-amber-50/80 px-3.5 py-2.5 text-[12px] text-amber-800 ring-1 ring-amber-500/20 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-400/20">
                    {activeConversation.compactedSummary}
                  </div>
                )}

                {messages.map((msg, idx) => {
                  const isLast = idx === messages.length - 1;
                  const isLoadingAssistant =
                    msg.role === "assistant" && !msg.content && isResponding && isLast;

                  if (msg.role === "user") {
                    return (
                      <motion.div
                        animate={{ opacity: 1, y: 0 }}
                        className="flex items-start justify-end gap-3"
                        initial={{ opacity: 0, y: 8 }}
                        key={msg.id}
                        transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
                      >
                        <div className="flex max-w-[82%] flex-col items-end gap-1.5">
                          <div className="rounded-2xl rounded-tr-sm bg-zinc-900 px-4 py-2.5 text-[14px] leading-relaxed text-white shadow-xs dark:bg-zinc-100 dark:text-zinc-900">
                            {msg.command && (
                              <span className="mb-1 inline-flex items-center rounded-md bg-white/15 px-1.5 py-0.5 font-mono text-[10.5px] font-medium dark:bg-black/10">
                                /{msg.command}
                              </span>
                            )}
                            {msg.isVoice && (
                              <div className="mb-1 flex items-center gap-1.5 text-[11px] opacity-80">
                                <Mic className="size-3" />
                                <span>
                                  Voice note · {msg.voiceDuration ?? 0}s
                                </span>
                              </div>
                            )}
                            <p className="whitespace-pre-wrap">{msg.content}</p>
                          </div>

                          {msg.attachments && msg.attachments.length > 0 && (
                            <div className="flex flex-wrap justify-end gap-1.5">
                              {msg.attachments.map((file) => (
                                <span
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-100 px-2.5 py-1 text-[11.5px] text-zinc-600 ring-1 ring-zinc-200/80 dark:bg-white/[0.06] dark:text-zinc-300 dark:ring-white/10"
                                  key={file.id}
                                >
                                  <FileText className="size-3 opacity-70" />
                                  <span className="max-w-[160px] truncate">
                                    {file.name}
                                  </span>
                                  <span className="text-[10px] text-zinc-400">
                                    {formatBytes(file.size)}
                                  </span>
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                        <UserAvatar
                          className="mt-0.5"
                          profile={settings.profile}
                          size="sm"
                        />
                      </motion.div>
                    );
                  }

                  return (
                    <motion.div
                      animate={{ opacity: 1, y: 0 }}
                      className="flex items-start gap-3"
                      initial={{ opacity: 0, y: 8 }}
                      key={msg.id}
                      transition={{ duration: 0.24, ease: [0.23, 1, 0.32, 1] }}
                    >
                      <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-zinc-700 ring-1 ring-zinc-200/90 dark:bg-zinc-900 dark:text-zinc-200 dark:ring-white/12">
                        <Sparkles className="size-3.5" />
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="mb-1 flex items-center gap-2 text-[11.5px] text-zinc-400 dark:text-zinc-500">
                          <span className="truncate font-medium text-zinc-700 dark:text-zinc-300">
                            {msg.model || activeModelId}
                          </span>
                          {msg.effort && (
                            <span className="rounded-full bg-zinc-100 px-1.5 py-0.5 text-[10px] text-zinc-500 dark:bg-white/[0.06] dark:text-zinc-400">
                              {msg.effort} effort
                            </span>
                          )}
                        </div>

                        {/* Kokonut UI AI Reasoning trace */}
                        {msg.reasoningSteps &&
                          msg.reasoningSteps.length > 0 &&
                          settings.preferences.showReasoning && (
                            <div className="mb-3">
                              <AIReasoning
                                seconds={msg.reasoningSeconds ?? 1}
                                steps={msg.reasoningSteps}
                                streaming={isResponding && isLast && !msg.content}
                              />
                            </div>
                          )}

                        {/* Kokonut UI AI Text Loading while awaiting first words */}
                        {isLoadingAssistant ? (
                          <div className="py-1">
                            <AITextLoading
                              className="justify-start text-sm"
                              showElapsed
                              texts={[
                                "Thinking...",
                                "Reading your context...",
                                "Drafting response...",
                                "Almost ready...",
                              ]}
                            />
                          </div>
                        ) : msg.error ? (
                          <div className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-[13.5px] text-rose-700 ring-1 ring-rose-500/20 dark:bg-rose-500/10 dark:text-rose-300 dark:ring-rose-400/20">
                            {msg.content}
                          </div>
                        ) : (
                          <>
                            <MarkdownContent
                              compact={compactDensity}
                              content={msg.content}
                            />
                            {msg.citations && msg.citations.length > 0 && (
                              <SourceReference citations={msg.citations} />
                            )}
                            {!(isResponding && isLast) && msg.content && (
                              <MessageActions
                                content={msg.content}
                                feedback={msg.feedback}
                                onFeedback={(val) =>
                                  activeConversation &&
                                  setMessageFeedback(
                                    activeConversation.id,
                                    msg.id,
                                    val
                                  )
                                }
                                onRetry={() => handleRetry(msg.id)}
                              />
                            )}
                          </>
                        )}
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            )}
            <div ref={bottomRef} />
          </div>
        </div>

        {/* Scroll-to-bottom floating pill */}
        <AnimatePresence>
          {showScrollPill && messages.length > 0 && (
            <motion.button
              animate={{ opacity: 1, y: 0 }}
              className="absolute bottom-[168px] left-1/2 z-20 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-zinc-900 px-3.5 py-1.5 text-[12px] font-medium text-white shadow-lg ring-1 ring-white/10 hover:bg-zinc-800 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
              exit={{ opacity: 0, y: 8 }}
              initial={{ opacity: 0, y: 8 }}
              onClick={() => {
                setShowScrollPill(false);
                scrollToBottom("smooth");
              }}
              type="button"
            >
              <ArrowDown className="size-3.5" />
              <span>{isResponding ? "New reply" : "Jump to latest"}</span>
            </motion.button>
          )}
        </AnimatePresence>

        {/* Bottom Composer (Kokonut UI @kokonutui/ai-composer) */}
        <div className="shrink-0 bg-gradient-to-t from-white via-white to-white/0 px-3 pt-2 pb-3 sm:px-6 dark:from-zinc-950 dark:via-zinc-950 dark:to-zinc-950/0">
          <div className="mx-auto w-full max-w-[780px]">
            {chatMode === "local-rag" && (
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 px-1 text-[11.5px]">
                <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300">
                  <Database className="size-3" />
                  <span className="font-medium">
                    Local RAG {ragOnline ? "Online" : "Offline"}
                  </span>
                  <span className="text-zinc-400">·</span>
                  <span className="text-zinc-500 dark:text-zinc-400">
                    {composerSources.length} PDF
                    {composerSources.length === 1 ? "" : "s"} indexed · Attach
                    PDF to index or type <code className="font-mono">@</code>{" "}
                    to target a doc
                  </span>
                </span>
                <Link
                  className="font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                  href="/knowledge-base"
                >
                  Manage PDFs
                </Link>
              </div>
            )}

            <AIComposer
              accept=".pdf"
              className="max-w-none py-0"
              defaultModel={composerDefaultModel}
              defaultValue={preselectedComposerDefault}
              key={`${chatMode}:${preselectedDocId ?? "none"}:${settings.api.provider}:${settings.api.baseUrl}`}
              maxFileSize={25 * 1024 * 1024}
              maxFiles={4}
              models={composerModels}
              onError={(err) => toast(err.message, "error")}
              onStop={handleStop}
              onSubmit={(message, { signal }) =>
                sendMessage(message.text, {
                  model: message.model,
                  files: message.files,
                  sources: message.sources,
                  signal,
                })
              }
              placeholder={
                chatMode === "local-rag"
                  ? "Ask a question about your PDFs… Type @ to select a document"
                  : displayName
                    ? `Message Nova, ${displayName}… Type @ to attach a KB PDF`
                    : "Ask anything… Type @ to attach a KB PDF"
              }
              sources={composerSources}
              status={composerStatus}
              tokenLimit={chatMode === "local-rag" ? 4096 : CONTEXT_LIMIT}
            />
            <div className="mt-2 flex items-center justify-between px-1 text-[11px] text-zinc-400 dark:text-zinc-500">
              <span>
                {chatMode === "local-rag"
                  ? "100% Local RAG · Ollama + ChromaDB · Zero cloud fallback"
                  : settings.api.provider === "builtin"
                    ? "Built-in Smart Assistant · Local storage"
                    : `Connected to ${providerDisplayName} · Key stored locally`}
              </span>
              <Link
                className="transition-colors hover:text-zinc-700 dark:hover:text-zinc-300"
                href={chatMode === "local-rag" ? "/knowledge-base" : "/settings"}
              >
                {chatMode === "local-rag"
                  ? "Open Knowledge Base"
                  : "Manage profile & API"}
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Voice Input Modal using Kokonut UI @kokonutui/ai-voice */}
      <AnimatePresence>
        {voiceOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              animate={{ opacity: 1 }}
              className="fixed inset-0 bg-black/45 backdrop-blur-xs"
              exit={{ opacity: 0 }}
              initial={{ opacity: 0 }}
              onClick={() => setVoiceOpen(false)}
            />
            <motion.div
              animate={{ opacity: 1, scale: 1, y: 0 }}
              className="relative z-10 w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl ring-1 ring-black/[0.08] dark:bg-zinc-900 dark:ring-white/10"
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
            >
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <h3 className="text-[15px] font-semibold text-zinc-900 dark:text-zinc-100">
                    Voice Input
                  </h3>
                  <p className="text-[12px] text-zinc-500 dark:text-zinc-400">
                    Record a voice message, play it back, or send it to chat.
                  </p>
                </div>
                <button
                  aria-label="Close voice input"
                  className="flex size-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-100 hover:text-zinc-800 dark:hover:bg-white/[0.08] dark:hover:text-white"
                  onClick={() => setVoiceOpen(false)}
                  type="button"
                >
                  <X className="size-4" />
                </button>
              </div>
              <AIVoice
                demo={false}
                onDiscard={() => toast("Recording discarded", "info")}
                onSend={(duration) => {
                  setVoiceOpen(false);
                  void sendMessage(
                    `Voice message (${Math.max(1, Math.round(duration))}s) — please summarize my options and suggest next steps.`,
                    {
                      isVoice: true,
                      voiceDuration: Math.max(1, Math.round(duration)),
                    }
                  );
                }}
              />
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
