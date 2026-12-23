import type { MemoryItem } from "@/components/kokonutui/ai-memory";
import {
  DEFAULT_MEMORIES,
  DEFAULT_SETTINGS,
  type Conversation,
  type UserProfile,
  type UserSettings,
} from "@/lib/types";

export const STORAGE_KEYS = {
  settings: "novachat.settings.v1",
  conversations: "novachat.conversations.v1",
  memories: "novachat.memories.v1",
} as const;

function safeParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function loadSettings(): UserSettings {
  if (typeof window === "undefined") return DEFAULT_SETTINGS;
  const parsed = safeParse<Partial<UserSettings> | null>(
    window.localStorage.getItem(STORAGE_KEYS.settings),
    null
  );
  if (!parsed) return DEFAULT_SETTINGS;
  return {
    profile: { ...DEFAULT_SETTINGS.profile, ...(parsed.profile ?? {}) },
    preferences: {
      ...DEFAULT_SETTINGS.preferences,
      ...(parsed.preferences ?? {}),
    },
    api: { ...DEFAULT_SETTINGS.api, ...(parsed.api ?? {}) },
    updatedAt: parsed.updatedAt ?? null,
  };
}

export function saveSettings(settings: UserSettings): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      STORAGE_KEYS.settings,
      JSON.stringify(settings)
    );
  } catch {
    // Ignore quota errors cleanly
  }
}

export function loadConversations(): Conversation[] {
  if (typeof window === "undefined") return [];
  const parsed = safeParse<Conversation[]>(
    window.localStorage.getItem(STORAGE_KEYS.conversations),
    []
  );
  return Array.isArray(parsed) ? parsed : [];
}

export function saveConversations(conversations: Conversation[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      STORAGE_KEYS.conversations,
      JSON.stringify(conversations)
    );
  } catch {
    // Ignore quota errors cleanly
  }
}

export function loadMemories(): MemoryItem[] {
  if (typeof window === "undefined") return DEFAULT_MEMORIES;
  const raw = window.localStorage.getItem(STORAGE_KEYS.memories);
  if (raw === null) return DEFAULT_MEMORIES;
  const parsed = safeParse<MemoryItem[]>(raw, DEFAULT_MEMORIES);
  return Array.isArray(parsed) ? parsed : DEFAULT_MEMORIES;
}

export function saveMemories(memories: MemoryItem[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEYS.memories, JSON.stringify(memories));
  } catch {
    // Ignore quota errors cleanly
  }
}

export function getDisplayName(profile: UserProfile): string {
  const display = profile.displayName.trim();
  if (display) return display;
  const full = profile.fullName.trim();
  if (full) return full.split(/\s+/)[0];
  return "";
}

export function getInitials(profile: UserProfile): string {
  const source = (profile.fullName || profile.displayName || profile.email).trim();
  if (!source) return "U";
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatRelativeTime(iso: string): string {
  const date = new Date(iso);
  const diffMs = Date.now() - date.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function createId(prefix = "id"): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function buildProfileSummaryText(settings: UserSettings): string {
  const { profile, preferences } = settings;
  const parts: string[] = [];
  if (profile.fullName) parts.push(`Name: ${profile.fullName}`);
  if (profile.displayName) parts.push(`Preferred name: ${profile.displayName}`);
  if (profile.role) parts.push(`Role: ${profile.role}`);
  if (profile.location) parts.push(`Location: ${profile.location}`);
  if (profile.bio) parts.push(`About: ${profile.bio}`);
  if (preferences.customInstructions) {
    parts.push(`Custom instructions: ${preferences.customInstructions}`);
  }
  return parts.join("\n");
}
