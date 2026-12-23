import type { PromptModel } from "@/components/kokonutui/ai-prompt";
import type { ReasoningStep } from "@/components/kokonutui/ai-reasoning";
import type { MemoryItem } from "@/components/kokonutui/ai-memory";
import type { RagSourceCitation } from "@/lib/rag/local-rag-client";

export type EffortLevel = "Low" | "Medium" | "High";

export type ResponseStyle =
  | "Balanced"
  | "Concise"
  | "Detailed"
  | "Technical"
  | "Friendly";

export type APIProvider = "builtin" | "openai" | "anthropic" | "gemini";

export type FontDensity = "comfortable" | "compact";

export interface UserProfile {
  fullName: string;
  displayName: string;
  email: string;
  role: string;
  location: string;
  website: string;
  bio: string;
  avatarDataUrl: string | null;
}

export interface AIPreferences {
  defaultModel: string;
  defaultEffort: EffortLevel;
  responseStyle: ResponseStyle;
  customInstructions: string;
  includeProfileInContext: boolean;
  showReasoning: boolean;
  autoSaveChats: boolean;
  fontDensity: FontDensity;
}

export interface APIConfig {
  provider: APIProvider;
  apiKey: string;
  baseUrl: string;
  customModelId: string;
  temperature?: number;
  topP?: number;
  maxTokens?: number;
  stream?: boolean;
  sendReasoningEffort?: boolean;
  discoveredModels?: string[];
}

export interface UserSettings {
  profile: UserProfile;
  preferences: AIPreferences;
  api: APIConfig;
  updatedAt: string | null;
}

export interface ChatAttachmentMeta {
  id: string;
  name: string;
  size: number;
  type: string;
}

export type MessageFeedback = "up" | "down" | null;

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  model?: string;
  effort?: string | null;
  command?: string | null;
  attachments?: ChatAttachmentMeta[];
  reasoningSteps?: ReasoningStep[];
  reasoningSeconds?: number;
  feedback?: MessageFeedback;
  isVoice?: boolean;
  voiceDuration?: number;
  error?: boolean;
  mode?: "cloud" | "local-rag";
  citations?: RagSourceCitation[];
  contextTokens?: number;
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
  compactedSummary?: string;
}

export interface AppBackupData {
  version: 1;
  exportedAt: string;
  settings: UserSettings;
  memories: MemoryItem[];
  conversations: Conversation[];
}

export const CHAT_MODELS: PromptModel[] = [
  {
    name: "Claude Sonnet 4.5",
    description: "Balanced intelligence for everyday chat & code",
    efforts: ["Low", "Medium", "High"],
    defaultEffort: "Medium",
  },
  {
    name: "Claude Opus 4.5",
    description: "Deep reasoning for architecture & complex tasks",
    efforts: ["Low", "Medium", "High"],
    defaultEffort: "High",
  },
  {
    name: "GPT-4o",
    description: "Fast multimodal reasoning across text & files",
    efforts: ["Low", "Medium", "High"],
    defaultEffort: "Medium",
  },
  {
    name: "Gemini 2.5 Pro",
    description: "Huge context window for docs & long analysis",
    efforts: ["Low", "Medium", "High"],
    defaultEffort: "Medium",
  },
  {
    name: "Claude Haiku 4.5",
    description: "Ultra-fast responses, no thinking delay",
  },
];

export const EFFORT_LEVELS: {
  value: EffortLevel;
  label: string;
  description: string;
}[] = [
  { value: "Low", label: "Low", description: "Fast, direct replies" },
  { value: "Medium", label: "Medium", description: "Brief step-by-step check" },
  { value: "High", label: "High", description: "Deeper reasoning trace" },
];

export const RESPONSE_STYLES: {
  value: ResponseStyle;
  label: string;
  description: string;
}[] = [
  {
    value: "Balanced",
    label: "Balanced",
    description: "Clear, helpful, and naturally paced",
  },
  {
    value: "Concise",
    label: "Concise",
    description: "Short answers, straight to the point",
  },
  {
    value: "Detailed",
    label: "Detailed",
    description: "Thorough explanations with examples",
  },
  {
    value: "Technical",
    label: "Technical",
    description: "Precise engineering language and code",
  },
  {
    value: "Friendly",
    label: "Friendly",
    description: "Warm, conversational, encouraging tone",
  },
];

export const API_PROVIDERS: {
  value: APIProvider;
  label: string;
  description: string;
  placeholderKey: string;
  defaultModelId: string;
}[] = [
  {
    value: "builtin",
    label: "Built-in Smart Assistant",
    description: "Works instantly with no API key. Uses your stored profile & memory.",
    placeholderKey: "No API key required",
    defaultModelId: "nova-local",
  },
  {
    value: "openai",
    label: "OpenAI-Compatible",
    description: "NVIDIA Build, OpenAI, OpenRouter, Groq, Ollama, or any /v1 API.",
    placeholderKey: "nvapi-... / sk-...",
    defaultModelId: "gpt-4o-mini",
  },
  {
    value: "anthropic",
    label: "Anthropic",
    description: "Connect Claude models with your Anthropic API key.",
    placeholderKey: "sk-ant-...",
    defaultModelId: "claude-sonnet-4-20250514",
  },
  {
    value: "gemini",
    label: "Google Gemini",
    description: "Connect Gemini models using a Google AI Studio key.",
    placeholderKey: "AIza...",
    defaultModelId: "gemini-2.5-flash",
  },
];

export const DEFAULT_SETTINGS: UserSettings = {
  profile: {
    fullName: "",
    displayName: "",
    email: "",
    role: "",
    location: "",
    website: "",
    bio: "",
    avatarDataUrl: null,
  },
  preferences: {
    defaultModel: "Claude Sonnet 4.5",
    defaultEffort: "Medium",
    responseStyle: "Balanced",
    customInstructions: "",
    includeProfileInContext: true,
    showReasoning: true,
    autoSaveChats: true,
    fontDensity: "comfortable",
  },
  api: {
    provider: "builtin",
    apiKey: "",
    baseUrl: "",
    customModelId: "",
    temperature: 1,
    topP: 1,
    maxTokens: 2048,
    stream: true,
    sendReasoningEffort: true,
    discoveredModels: [],
  },
  updatedAt: null,
};

export const LOCAL_OLLAMA_MODELS: PromptModel[] = [
  {
    name: "qwen2.5:1.5b",
    description: "Fast local CPU chat model (default for 7.7 GB RAM)",
  },
  {
    name: "qwen2.5:3b",
    description: "Higher quality local model (uses ~2 GB RAM)",
  },
  {
    name: "llama3.2:3b",
    description: "Alternative local chat model via Ollama",
  },
];

export const DEFAULT_LOCAL_RAG_MODEL = "qwen2.5:1.5b";

export const DEFAULT_MEMORIES: MemoryItem[] = [
  {
    id: "mem-style",
    text: "Prefers clear, structured answers with practical examples",
    group: "Preferences",
    saved: "Default",
  },
  {
    id: "mem-code",
    text: "Uses TypeScript, React, and Next.js for web apps",
    group: "Work",
    saved: "Default",
  },
];

export const OPENAI_COMPATIBLE_PRESETS: {
  id: string;
  label: string;
  baseUrl: string;
  suggestedModel: string;
  requiresKey: boolean;
}[] = [
  {
    id: "nvidia",
    label: "NVIDIA Build",
    baseUrl: "https://integrate.api.nvidia.com/v1",
    suggestedModel: "thinkingmachines/inkling-2-mini",
    requiresKey: true,
  },
  {
    id: "openai",
    label: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    suggestedModel: "gpt-4o-mini",
    requiresKey: true,
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    suggestedModel: "openai/gpt-4o-mini",
    requiresKey: true,
  },
  {
    id: "groq",
    label: "Groq",
    baseUrl: "https://api.groq.com/openai/v1",
    suggestedModel: "llama-3.3-70b-versatile",
    requiresKey: true,
  },
  {
    id: "ollama",
    label: "Ollama (Local)",
    baseUrl: "http://localhost:11434/v1",
    suggestedModel: "llama3.2",
    requiresKey: false,
  },
];

export const NVIDIA_MODELS: PromptModel[] = [
  {
    name: "thinkingmachines/inkling-2-mini",
    description: "Fast reasoning model with live SSE streaming",
    efforts: ["Low", "Medium", "High"],
    defaultEffort: "High",
  },
  {
    name: "thinkingmachines/inkling-2-small",
    description: "Stronger reasoning & synthesis (NVIDIA Build)",
    efforts: ["Low", "Medium", "High"],
    defaultEffort: "High",
  },
  {
    name: "nvidia/nemotron-3.5-lightning-30b-a3b",
    description: "Fast reasoning & chat (NVIDIA Build)",
    efforts: ["Low", "Medium", "High"],
    defaultEffort: "Medium",
  },
  {
    name: "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning",
    description: "Compact omni reasoning model",
    efforts: ["Low", "Medium", "High"],
    defaultEffort: "Medium",
  },
  {
    name: "nvidia/nemotron-3-ultra-550b-a55b",
    description: "Frontier reasoning for complex work",
    efforts: ["Low", "Medium", "High"],
    defaultEffort: "High",
  },
  {
    name: "qwen/qwen4-35b-a3b",
    description: "Strong coding & multilingual reasoning",
    efforts: ["Low", "Medium", "High"],
    defaultEffort: "Medium",
  },
  {
    name: "moonshotai/kimi-k3.1-pro",
    description: "Deep synthesis & long-context chat",
    efforts: ["Low", "Medium", "High"],
    defaultEffort: "Medium",
  },
  {
    name: "z-ai/glm-5.3-flash",
    description: "Fast lightweight responses",
    efforts: ["Low", "Medium", "High"],
    defaultEffort: "Low",
  },
];

const OPENAI_MODELS: PromptModel[] = [
  {
    name: "gpt-4o-mini",
    description: "Fast and cost-effective for everyday chat",
    efforts: ["Low", "Medium", "High"],
    defaultEffort: "Medium",
  },
  {
    name: "gpt-4o",
    description: "Flagship multimodal reasoning model",
    efforts: ["Low", "Medium", "High"],
    defaultEffort: "Medium",
  },
  {
    name: "o4-mini",
    description: "Compact reasoning model for code & math",
    efforts: ["Low", "Medium", "High"],
    defaultEffort: "High",
  },
];

const ANTHROPIC_MODELS: PromptModel[] = [
  {
    name: "claude-sonnet-4-20250514",
    description: "Balanced intelligence for everyday chat & code",
    efforts: ["Low", "Medium", "High"],
    defaultEffort: "Medium",
  },
  {
    name: "claude-opus-4-20250514",
    description: "Most capable for complex reasoning",
    efforts: ["Low", "Medium", "High"],
    defaultEffort: "High",
  },
  {
    name: "claude-3-5-haiku-20241022",
    description: "Fastest Claude responses",
  },
];

const GEMINI_MODELS: PromptModel[] = [
  {
    name: "gemini-2.5-flash",
    description: "Fast reasoning with generous context",
    efforts: ["Low", "Medium", "High"],
    defaultEffort: "Medium",
  },
  {
    name: "gemini-2.5-pro",
    description: "Deep reasoning for coding & long analysis",
    efforts: ["Low", "Medium", "High"],
    defaultEffort: "High",
  },
];

export function isNvidiaBuildBaseUrl(baseUrl?: string): boolean {
  return Boolean(baseUrl && baseUrl.toLowerCase().includes("nvidia.com"));
}

export function isLocalEndpoint(baseUrl?: string): boolean {
  if (!baseUrl) return false;
  const lower = baseUrl.toLowerCase();
  return lower.includes("localhost") || lower.includes("127.0.0.1");
}

export function isProviderReady(api: APIConfig): boolean {
  if (api.provider === "builtin") return false;
  if (api.apiKey.trim()) return true;
  return api.provider === "openai" && isLocalEndpoint(api.baseUrl);
}

export function getProviderDisplayName(api: APIConfig): string {
  if (api.provider === "builtin") return "Built-in";
  if (api.provider === "openai") {
    const url = (api.baseUrl || "").toLowerCase();
    if (url.includes("nvidia.com")) return "NVIDIA Build";
    if (url.includes("openrouter.ai")) return "OpenRouter";
    if (url.includes("groq.com")) return "Groq";
    if (url.includes("together.xyz")) return "Together AI";
    if (url.includes("fireworks.ai")) return "Fireworks";
    if (url.includes("localhost:11434") || url.includes("127.0.0.1:11434")) {
      return "Ollama";
    }
    if (!url || url.includes("api.openai.com")) return "OpenAI";
    try {
      return new URL(api.baseUrl).hostname.replace(/^www\./, "");
    } catch {
      return "Custom API";
    }
  }
  const match = API_PROVIDERS.find((p) => p.value === api.provider);
  return match?.label ?? api.provider;
}

export function getActiveModelId(settings: UserSettings): string {
  const { api, preferences } = settings;
  if (isProviderReady(api)) {
    const custom = api.customModelId.trim();
    if (custom) return custom;
    const providerMeta = API_PROVIDERS.find((p) => p.value === api.provider);
    return providerMeta?.defaultModelId ?? preferences.defaultModel;
  }
  return preferences.defaultModel;
}

export function getAvailableChatModels(settings: UserSettings): PromptModel[] {
  const { api } = settings;
  if (!isProviderReady(api)) {
    return CHAT_MODELS;
  }

  let base: PromptModel[];
  if (api.discoveredModels && api.discoveredModels.length > 0) {
    const providerLabel = getProviderDisplayName(api);
    base = api.discoveredModels.map((name) => ({
      name,
      description: `Live model · ${providerLabel}`,
      efforts: ["Low", "Medium", "High"],
      defaultEffort: settings.preferences.defaultEffort,
    }));
  } else if (api.provider === "openai") {
    base = isNvidiaBuildBaseUrl(api.baseUrl) ? NVIDIA_MODELS : OPENAI_MODELS;
  } else if (api.provider === "anthropic") {
    base = ANTHROPIC_MODELS;
  } else {
    base = GEMINI_MODELS;
  }

  const custom = api.customModelId.trim();
  if (custom && !base.some((m) => m.name === custom)) {
    return [
      {
        name: custom,
        description: `Custom model (${getProviderDisplayName(api)})`,
        efforts: ["Low", "Medium", "High"],
        defaultEffort: settings.preferences.defaultEffort,
      },
      ...base,
    ];
  }
  return base;
}
