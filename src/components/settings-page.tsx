"use client";

import {
  AlertTriangle,
  ArrowLeft,
  Brain,
  Check,
  Database,
  Download,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Loader2,
  MapPin,
  Monitor,
  Moon,
  Palette,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  User,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useTheme } from "next-themes";
import { type ChangeEvent, useMemo, useRef, useState } from "react";
import { useApp } from "@/components/app-provider";
import AIMemory, {
  type MemoryChange,
  type MemoryItem,
} from "@/components/kokonutui/ai-memory";
import { ThemeToggle } from "@/components/theme-toggle";
import { UserAvatar } from "@/components/user-avatar";
import { estimateTokens, formatRelativeTime, getDisplayName } from "@/lib/storage";
import {
  API_PROVIDERS,
  type AppBackupData,
  CHAT_MODELS,
  EFFORT_LEVELS,
  isLocalEndpoint,
  OPENAI_COMPATIBLE_PRESETS,
  RESPONSE_STYLES,
  type UserSettings,
} from "@/lib/types";
import { cn } from "@/lib/utils";

type SettingsTab = "profile" | "preferences" | "memory" | "api" | "data";

const NAV_ITEMS: {
  id: SettingsTab;
  label: string;
  description: string;
  icon: typeof User;
}[] = [
  {
    id: "profile",
    label: "Profile",
    description: "Name, role & avatar",
    icon: User,
  },
  {
    id: "preferences",
    label: "AI Preferences",
    description: "Model, tone & rules",
    icon: SlidersHorizontal,
  },
  {
    id: "memory",
    label: "Memory",
    description: "Facts Nova remembers",
    icon: Brain,
  },
  {
    id: "api",
    label: "API & Models",
    description: "Provider & key",
    icon: KeyRound,
  },
  {
    id: "data",
    label: "Appearance & Data",
    description: "Theme, export & reset",
    icon: Database,
  },
];

function SettingToggle({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-3.5">
      <div className="min-w-0">
        <div className="text-[13.5px] font-medium text-zinc-900 dark:text-zinc-100">
          {label}
        </div>
        <p className="mt-0.5 text-[12.5px] leading-relaxed text-zinc-500 dark:text-zinc-400">
          {description}
        </p>
      </div>
      <button
        aria-checked={checked}
        className={cn(
          "relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-indigo-500/50 focus-visible:outline-hidden",
          checked
            ? "bg-zinc-900 dark:bg-white"
            : "bg-zinc-200 dark:bg-zinc-700"
        )}
        onClick={() => onChange(!checked)}
        role="switch"
        type="button"
      >
        <span
          className={cn(
            "block size-4 translate-x-0.5 rounded-full bg-white shadow-xs transition-transform duration-200 dark:bg-zinc-900",
            checked && "translate-x-[18px]"
          )}
        />
      </button>
    </div>
  );
}

function smartRemember(text: string, existing: MemoryItem[]): MemoryChange {
  const clean = text.trim();
  const lower = clean.toLowerCase();

  const findReplaceId = (keywords: string[]) =>
    existing.find((m) =>
      keywords.some((kw) => m.text.toLowerCase().includes(kw))
    )?.id;

  if (lower.includes("my name is") || lower.includes("call me")) {
    const match = clean.match(/(?:my name is|call me)\s+([^.,!]+)/i);
    const val = match?.[1]?.trim() || clean;
    const replaces = findReplaceId(["goes by", "name is", "call me"]);
    return {
      reply: `Got it — I'll remember to call you ${val}.`,
      memory: { text: `Goes by ${val}`, group: "About you", replaces },
    };
  }

  if (lower.includes("live in") || lower.includes("moved to") || lower.includes("based in")) {
    const match = clean.match(/(?:live in|moved to|based in)\s+([^.,!]+)/i);
    const val = match?.[1]?.trim() || clean;
    const replaces = findReplaceId(["lives in", "based in", "moved to"]);
    return {
      reply: `Updated your location to ${val}.`,
      memory: { text: `Lives in ${val}`, group: "About you", replaces },
    };
  }

  if (lower.includes("work as") || lower.includes("i am a ") || lower.includes("i'm a ")) {
    const match = clean.match(/(?:work as|i am a|i'm a)\s+([^.,!]+)/i);
    const val = match?.[1]?.trim() || clean;
    const replaces = findReplaceId(["works as", "role:", "engineer", "designer", "developer"]);
    return {
      reply: `Noted — saved your role as ${val}.`,
      memory: { text: `Works as ${val}`, group: "Work", replaces },
    };
  }

  if (lower.includes("prefer") || lower.includes("always ") || lower.includes("like ")) {
    return {
      reply: "Saved that preference so future replies match how you like to work.",
      memory: { text: clean, group: "Preferences" },
    };
  }

  return {
    reply: "Saved to your memory. You can edit or forget it anytime from the panel.",
    memory: { text: clean, group: "About you" },
  };
}

const inputClass =
  "h-9.5 w-full rounded-xl bg-white px-3 text-[13.5px] text-zinc-900 ring-1 ring-zinc-200/90 placeholder:text-zinc-400 outline-hidden transition-all focus:ring-2 focus:ring-indigo-500/35 dark:bg-zinc-900 dark:text-zinc-100 dark:ring-white/10 dark:placeholder:text-zinc-500 dark:focus:ring-indigo-400/35";

const labelClass =
  "mb-1.5 block text-[12.5px] font-medium text-zinc-700 dark:text-zinc-300";

export function SettingsPageClient() {
  const {
    hydrated,
    settings,
    updateSettings,
    resetSettings,
    memories,
    addMemory,
    editMemory,
    forgetMemory,
    conversations,
    clearConversations,
    exportBackup,
    importBackup,
    toast,
  } = useApp();

  const { theme, setTheme } = useTheme();
  const [activeTab, setActiveTab] = useState<SettingsTab>("profile");
  const [draftOverride, setDraftOverride] = useState<UserSettings | null>(null);
  const [showKey, setShowKey] = useState(false);
  const [confirmClearChats, setConfirmClearChats] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [loadingModels, setLoadingModels] = useState(false);
  const [modelsStatus, setModelsStatus] = useState<string | null>(null);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const handleLoadModels = async () => {
    setLoadingModels(true);
    setModelsStatus(null);
    try {
      const res = await fetch("/api/models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: draft.api.provider,
          apiKey: draft.api.apiKey,
          baseUrl: draft.api.baseUrl,
        }),
      });
      const data = (await res.json()) as { models?: string[]; error?: string };
      if (!res.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      const models = data.models ?? [];
      setDraft((prev) => ({
        ...prev,
        api: {
          ...prev.api,
          discoveredModels: models,
          customModelId:
            prev.api.customModelId.trim() || models[0] || prev.api.customModelId,
        },
      }));
      setModelsStatus(`Loaded ${models.length} live models`);
      toast(`Loaded ${models.length} models from endpoint`);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to load models.";
      setModelsStatus(msg);
      toast(msg, "error");
    } finally {
      setLoadingModels(false);
    }
  };

  const draft = draftOverride ?? settings;
  const setDraft = (updater: (prev: UserSettings) => UserSettings) => {
    setDraftOverride((prev) => updater(prev ?? settings));
  };

  const isDirty = useMemo(() => {
    if (!draftOverride) return false;
    return (
      JSON.stringify({
        profile: draftOverride.profile,
        preferences: draftOverride.preferences,
        api: draftOverride.api,
      }) !==
      JSON.stringify({
        profile: settings.profile,
        preferences: settings.preferences,
        api: settings.api,
      })
    );
  }, [draftOverride, settings]);

  const handleSave = () => {
    updateSettings(draft);
    setDraftOverride(null);
    toast("Settings saved successfully");
  };

  const handleDiscard = () => {
    setDraftOverride(null);
    toast("Changes discarded", "info");
  };

  const handleAvatarUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast("Please choose an image file", "error");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toast("Image must be smaller than 2 MB", "error");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setDraft((prev) => ({
          ...prev,
          profile: { ...prev.profile, avatarDataUrl: reader.result as string },
        }));
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleExport = () => {
    const data = exportBackup();
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `novachat-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast("Backup exported as JSON");
  };

  const handleImport = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as AppBackupData;
        importBackup(parsed);
      } catch {
        toast("Invalid backup JSON file", "error");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const previewName = getDisplayName(draft.profile) || "there";
  const selectedProvider =
    API_PROVIDERS.find((p) => p.value === draft.api.provider) ?? API_PROVIDERS[0];

  const profileFieldsFilled = [
    draft.profile.fullName,
    draft.profile.displayName,
    draft.profile.email,
    draft.profile.role,
    draft.profile.location,
    draft.profile.website,
    draft.profile.bio,
  ].filter((v) => v.trim().length > 0).length;

  return (
    <div className="min-h-dvh bg-zinc-50/70 pb-24 dark:bg-zinc-950">
      {/* Top Header */}
      <header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-white/85 backdrop-blur-md dark:border-white/[0.07] dark:bg-zinc-950/85">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-zinc-600 ring-1 ring-zinc-200/80 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:ring-white/10 dark:hover:bg-white/[0.07] dark:hover:text-white"
              href="/"
            >
              <ArrowLeft className="size-3.5" />
              <span>Back to chat</span>
            </Link>
            <div className="hidden h-4 w-px bg-zinc-200 sm:block dark:bg-white/10" />
            <h1 className="text-[15px] font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
              Settings
            </h1>
          </div>

          <div className="flex items-center gap-2">
            {isDirty ? (
              <span className="hidden items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-[11.5px] font-medium text-amber-700 ring-1 ring-amber-500/20 sm:inline-flex dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-400/20">
                <span className="size-1.5 rounded-full bg-amber-500" />
                Unsaved changes
              </span>
            ) : (
              settings.updatedAt && (
                <span className="hidden items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11.5px] font-medium text-emerald-700 ring-1 ring-emerald-500/20 sm:inline-flex dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-400/20">
                  <Check className="size-3" />
                  Saved {formatRelativeTime(settings.updatedAt)}
                </span>
              )
            )}
            <ThemeToggle size="sm" />
          </div>
        </div>
      </header>

      {/* Main Content */}
      <div className="mx-auto grid max-w-5xl grid-cols-1 gap-6 px-4 pt-6 sm:px-6 md:grid-cols-[224px_1fr] md:gap-8 md:pt-8">
        {/* Left Navigation */}
        <nav className="flex gap-1.5 overflow-x-auto pb-1 md:flex-col md:overflow-visible md:pb-0">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                className={cn(
                  "flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-left transition-all md:w-full",
                  active
                    ? "bg-white text-zinc-900 shadow-[0_1px_2px_rgb(0_0_0/0.05)] ring-1 ring-zinc-200/90 dark:bg-zinc-900 dark:text-white dark:ring-white/10"
                    : "text-zinc-600 hover:bg-zinc-200/50 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.05] dark:hover:text-zinc-100"
                )}
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                type="button"
              >
                <Icon
                  className={cn(
                    "size-4 shrink-0",
                    active
                      ? "text-indigo-600 dark:text-indigo-400"
                      : "text-zinc-400 dark:text-zinc-500"
                  )}
                />
                <div className="min-w-0">
                  <div className="whitespace-nowrap text-[13px] font-medium leading-tight">
                    {item.label}
                  </div>
                  <div className="mt-0.5 hidden truncate text-[11px] text-zinc-400 md:block dark:text-zinc-500">
                    {item.description}
                  </div>
                </div>
              </button>
            );
          })}
        </nav>

        {/* Active Section Panel */}
        <div className="min-w-0">
          <AnimatePresence mode="wait">
            <motion.div
              animate={{ opacity: 1, y: 0 }}
              className="space-y-6"
              exit={{ opacity: 0, y: -4 }}
              initial={{ opacity: 0, y: 6 }}
              key={activeTab}
              transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
            >
              {/* PROFILE TAB */}
              {activeTab === "profile" && (
                <>
                  <section className="rounded-2xl bg-white p-5 shadow-[0_1px_2px_rgb(0_0_0/0.04)] ring-1 ring-zinc-200/80 sm:p-6 dark:bg-zinc-900/60 dark:ring-white/[0.08]">
                    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-100 pb-5 dark:border-white/[0.06]">
                      <div>
                        <h2 className="text-[16px] font-semibold text-zinc-900 dark:text-zinc-50">
                          User Profile
                        </h2>
                        <p className="mt-0.5 text-[13px] text-zinc-500 dark:text-zinc-400">
                          Stored locally in your browser and shared with NovaChat when enabled.
                        </p>
                      </div>
                      <span className="rounded-full bg-zinc-100 px-2.5 py-1 text-[11.5px] font-medium text-zinc-600 dark:bg-white/[0.07] dark:text-zinc-300">
                        {profileFieldsFilled}/7 fields filled
                      </span>
                    </div>

                    {/* Avatar row */}
                    <div className="flex flex-wrap items-center gap-4 py-5">
                      <UserAvatar profile={draft.profile} size="lg" />
                      <div className="min-w-0 flex-1">
                        <div className="text-[13.5px] font-medium text-zinc-900 dark:text-zinc-100">
                          Profile photo
                        </div>
                        <p className="mt-0.5 text-[12px] text-zinc-500 dark:text-zinc-400">
                          PNG, JPG, or WebP up to 2 MB. Falls back to your initials.
                        </p>
                        <div className="mt-2.5 flex items-center gap-2">
                          <input
                            accept="image/*"
                            className="sr-only"
                            onChange={handleAvatarUpload}
                            ref={avatarInputRef}
                            type="file"
                          />
                          <button
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-zinc-900 px-3 text-[12.5px] font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
                            onClick={() => avatarInputRef.current?.click()}
                            type="button"
                          >
                            <Upload className="size-3.5" />
                            Upload photo
                          </button>
                          {draft.profile.avatarDataUrl && (
                            <button
                              className="inline-flex h-8 items-center rounded-lg px-2.5 text-[12.5px] font-medium text-zinc-500 hover:bg-zinc-100 hover:text-rose-600 dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-rose-400"
                              onClick={() =>
                                setDraft((prev) => ({
                                  ...prev,
                                  profile: { ...prev.profile, avatarDataUrl: null },
                                }))
                              }
                              type="button"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Form fields */}
                    <div className="grid grid-cols-1 gap-4 pt-1 sm:grid-cols-2">
                      <div>
                        <label className={labelClass} htmlFor="fullName">
                          Full name
                        </label>
                        <input
                          className={inputClass}
                          id="fullName"
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              profile: { ...prev.profile, fullName: e.target.value },
                            }))
                          }
                          placeholder="e.g. Areeba Khan"
                          type="text"
                          value={draft.profile.fullName}
                        />
                      </div>
                      <div>
                        <label className={labelClass} htmlFor="displayName">
                          Preferred name / nickname
                        </label>
                        <input
                          className={inputClass}
                          id="displayName"
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              profile: {
                                ...prev.profile,
                                displayName: e.target.value,
                              },
                            }))
                          }
                          placeholder="What should Nova call you?"
                          type="text"
                          value={draft.profile.displayName}
                        />
                      </div>
                      <div>
                        <label className={labelClass} htmlFor="email">
                          Email address
                        </label>
                        <input
                          className={inputClass}
                          id="email"
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              profile: { ...prev.profile, email: e.target.value },
                            }))
                          }
                          placeholder="you@example.com"
                          type="email"
                          value={draft.profile.email}
                        />
                      </div>
                      <div>
                        <label className={labelClass} htmlFor="role">
                          Role / occupation
                        </label>
                        <input
                          className={inputClass}
                          id="role"
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              profile: { ...prev.profile, role: e.target.value },
                            }))
                          }
                          placeholder="e.g. Frontend Developer"
                          type="text"
                          value={draft.profile.role}
                        />
                      </div>
                      <div>
                        <label className={labelClass} htmlFor="location">
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="size-3.5 text-zinc-400" />
                            Location
                          </span>
                        </label>
                        <input
                          className={inputClass}
                          id="location"
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              profile: { ...prev.profile, location: e.target.value },
                            }))
                          }
                          placeholder="e.g. Mumbai, India"
                          type="text"
                          value={draft.profile.location}
                        />
                      </div>
                      <div>
                        <label className={labelClass} htmlFor="website">
                          <span className="inline-flex items-center gap-1">
                            <Globe className="size-3.5 text-zinc-400" />
                            Website / GitHub
                          </span>
                        </label>
                        <input
                          className={inputClass}
                          id="website"
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              profile: { ...prev.profile, website: e.target.value },
                            }))
                          }
                          placeholder="https://..."
                          type="url"
                          value={draft.profile.website}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className={labelClass} htmlFor="bio">
                          Bio / About you
                        </label>
                        <textarea
                          className="min-h-[96px] w-full resize-y rounded-xl bg-white p-3 text-[13.5px] leading-relaxed text-zinc-900 ring-1 ring-zinc-200/90 placeholder:text-zinc-400 outline-hidden transition-all focus:ring-2 focus:ring-indigo-500/35 dark:bg-zinc-900 dark:text-zinc-100 dark:ring-white/10 dark:placeholder:text-zinc-500 dark:focus:ring-indigo-400/35"
                          id="bio"
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              profile: { ...prev.profile, bio: e.target.value },
                            }))
                          }
                          placeholder="Tell Nova about your interests, goals, or tech stack so answers fit you better..."
                          value={draft.profile.bio}
                        />
                      </div>
                    </div>
                  </section>

                  {/* Live greeting preview */}
                  <section className="rounded-2xl bg-gradient-to-br from-indigo-50/70 via-white to-violet-50/60 p-5 ring-1 ring-indigo-500/15 dark:from-indigo-500/[0.08] dark:via-zinc-900/60 dark:to-violet-500/[0.06] dark:ring-indigo-400/20">
                    <div className="mb-3 flex items-center gap-1.5 text-[11.5px] font-medium uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                      <Sparkles className="size-3.5" />
                      <span>Live Chat Preview</span>
                    </div>
                    <div className="flex items-center gap-3.5">
                      <UserAvatar profile={draft.profile} size="md" />
                      <div>
                        <div className="text-[14.5px] font-semibold text-zinc-900 dark:text-zinc-50">
                          What can I help with, {previewName}?
                        </div>
                        <div className="text-[12.5px] text-zinc-500 dark:text-zinc-400">
                          {draft.profile.role || "No role set"}
                          {draft.profile.location
                            ? ` · ${draft.profile.location}`
                            : ""}
                          {` · ${draft.preferences.defaultModel} (${draft.preferences.responseStyle})`}
                        </div>
                      </div>
                    </div>
                  </section>
                </>
              )}

              {/* PREFERENCES TAB */}
              {activeTab === "preferences" && (
                <section className="rounded-2xl bg-white p-5 shadow-[0_1px_2px_rgb(0_0_0/0.04)] ring-1 ring-zinc-200/80 sm:p-6 dark:bg-zinc-900/60 dark:ring-white/[0.08]">
                  <div className="border-b border-zinc-100 pb-4 dark:border-white/[0.06]">
                    <h2 className="text-[16px] font-semibold text-zinc-900 dark:text-zinc-50">
                      AI Preferences & Personalization
                    </h2>
                    <p className="mt-0.5 text-[13px] text-zinc-500 dark:text-zinc-400">
                      Control the default model, tone, and custom instructions used in every chat.
                    </p>
                  </div>

                  {/* Default model */}
                  <div className="py-5">
                    <label className={labelClass}>Default model</label>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {CHAT_MODELS.map((model) => {
                        const selected =
                          draft.preferences.defaultModel === model.name;
                        return (
                          <button
                            className={cn(
                              "flex items-start justify-between gap-2 rounded-xl p-3 text-left ring-1 transition-all",
                              selected
                                ? "bg-indigo-50/70 ring-indigo-500/40 dark:bg-indigo-500/10 dark:ring-indigo-400/40"
                                : "bg-zinc-50/60 ring-zinc-200/80 hover:bg-zinc-100/70 dark:bg-white/[0.02] dark:ring-white/[0.07] dark:hover:bg-white/[0.05]"
                            )}
                            key={model.name}
                            onClick={() =>
                              setDraft((prev) => ({
                                ...prev,
                                preferences: {
                                  ...prev.preferences,
                                  defaultModel: model.name,
                                },
                              }))
                            }
                            type="button"
                          >
                            <div className="min-w-0">
                              <div className="text-[13px] font-semibold text-zinc-900 dark:text-zinc-100">
                                {model.name}
                              </div>
                              <div className="mt-0.5 text-[11.5px] text-zinc-500 dark:text-zinc-400">
                                {model.description}
                              </div>
                            </div>
                            {selected && (
                              <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-white dark:bg-indigo-400 dark:text-zinc-950">
                                <Check className="size-2.5" strokeWidth={3} />
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Effort & style */}
                  <div className="grid grid-cols-1 gap-5 border-t border-zinc-100 py-5 sm:grid-cols-2 dark:border-white/[0.06]">
                    <div>
                      <label className={labelClass}>Default reasoning effort</label>
                      <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-zinc-100 p-1 dark:bg-white/[0.06]">
                        {EFFORT_LEVELS.map((lvl) => {
                          const active =
                            draft.preferences.defaultEffort === lvl.value;
                          return (
                            <button
                              className={cn(
                                "rounded-lg py-1.5 text-[12.5px] font-medium transition-all",
                                active
                                  ? "bg-white text-zinc-900 shadow-xs dark:bg-zinc-900 dark:text-white"
                                  : "text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
                              )}
                              key={lvl.value}
                              onClick={() =>
                                setDraft((prev) => ({
                                  ...prev,
                                  preferences: {
                                    ...prev.preferences,
                                    defaultEffort: lvl.value,
                                  },
                                }))
                              }
                              type="button"
                            >
                              {lvl.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <label className={labelClass} htmlFor="responseStyle">
                        Response style
                      </label>
                      <select
                        className={inputClass}
                        id="responseStyle"
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            preferences: {
                              ...prev.preferences,
                              responseStyle: e.target
                                .value as UserSettings["preferences"]["responseStyle"],
                            },
                          }))
                        }
                        value={draft.preferences.responseStyle}
                      >
                        {RESPONSE_STYLES.map((style) => (
                          <option key={style.value} value={style.value}>
                            {style.label} — {style.description}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Custom instructions */}
                  <div className="border-t border-zinc-100 py-5 dark:border-white/[0.06]">
                    <div className="mb-1.5 flex items-center justify-between">
                      <label
                        className="text-[12.5px] font-medium text-zinc-700 dark:text-zinc-300"
                        htmlFor="customInstructions"
                      >
                        Custom system instructions
                      </label>
                      <span className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500">
                        ~{estimateTokens(draft.preferences.customInstructions)} tokens
                      </span>
                    </div>
                    <textarea
                      className="min-h-[110px] w-full resize-y rounded-xl bg-white p-3 text-[13.5px] leading-relaxed text-zinc-900 ring-1 ring-zinc-200/90 placeholder:text-zinc-400 outline-hidden transition-all focus:ring-2 focus:ring-indigo-500/35 dark:bg-zinc-900 dark:text-zinc-100 dark:ring-white/10 dark:placeholder:text-zinc-500 dark:focus:ring-indigo-400/35"
                      id="customInstructions"
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          preferences: {
                            ...prev.preferences,
                            customInstructions: e.target.value,
                          },
                        }))
                      }
                      placeholder="Example: Always answer with clean TypeScript examples. Avoid fluff and start with the solution."
                      value={draft.preferences.customInstructions}
                    />
                  </div>

                  {/* Toggles */}
                  <div className="divide-y divide-zinc-100 border-t border-zinc-100 pt-1 dark:divide-white/[0.06] dark:border-white/[0.06]">
                    <SettingToggle
                      checked={draft.preferences.includeProfileInContext}
                      description="Inject your stored profile, bio, and memories into every conversation (reflected in the Context Meter)."
                      label="Include profile info in chat context"
                      onChange={(checked) =>
                        setDraft((prev) => ({
                          ...prev,
                          preferences: {
                            ...prev.preferences,
                            includeProfileInContext: checked,
                          },
                        }))
                      }
                    />
                    <SettingToggle
                      checked={draft.preferences.showReasoning}
                      description="Display the collapsible step-by-step thinking trace above assistant replies."
                      label="Show reasoning trace"
                      onChange={(checked) =>
                        setDraft((prev) => ({
                          ...prev,
                          preferences: {
                            ...prev.preferences,
                            showReasoning: checked,
                          },
                        }))
                      }
                    />
                    <SettingToggle
                      checked={draft.preferences.autoSaveChats}
                      description="Automatically persist chat history in your browser's local storage."
                      label="Auto-save conversation history"
                      onChange={(checked) =>
                        setDraft((prev) => ({
                          ...prev,
                          preferences: {
                            ...prev.preferences,
                            autoSaveChats: checked,
                          },
                        }))
                      }
                    />
                  </div>
                </section>
              )}

              {/* MEMORY TAB (Kokonut UI @kokonutui/ai-memory) */}
              {activeTab === "memory" && (
                <section className="space-y-4">
                  <div className="rounded-2xl bg-white p-5 shadow-[0_1px_2px_rgb(0_0_0/0.04)] ring-1 ring-zinc-200/80 dark:bg-zinc-900/60 dark:ring-white/[0.08]">
                    <h2 className="text-[16px] font-semibold text-zinc-900 dark:text-zinc-50">
                      Saved Memory
                    </h2>
                    <p className="mt-0.5 text-[13px] text-zinc-500 dark:text-zinc-400">
                      Chat with the memory assistant below to save, update, edit, or forget lasting facts about you. Every change persists automatically and is shared with the main chat.
                    </p>
                  </div>

                  {hydrated && (
                    <AIMemory
                      className="max-w-none"
                      greeting={`Hi ${previewName}. Tell me any lasting preference or fact and I'll store it in your memory list.`}
                      initialMemories={memories}
                      onEdit={(memory) => {
                        editMemory(memory);
                        toast("Memory updated");
                      }}
                      onForget={(memory) => {
                        forgetMemory(memory.id);
                        toast("Memory removed", "info");
                      }}
                      onSave={(memory, replaced) => {
                        if (replaced) {
                          forgetMemory(replaced.id);
                        }
                        addMemory({
                          text: memory.text,
                          group: memory.group,
                          saved: memory.saved,
                        });
                        toast(
                          replaced ? "Memory updated" : "Saved to memory"
                        );
                      }}
                      remember={(text, current) => smartRemember(text, current)}
                      suggestions={[
                        "I prefer concise bullet-point answers",
                        "I work as a full-stack developer",
                        "I live in Bengaluru",
                      ]}
                      title="Memory Assistant"
                    />
                  )}
                </section>
              )}

              {/* API & MODELS TAB */}
              {activeTab === "api" && (
                <section className="rounded-2xl bg-white p-5 shadow-[0_1px_2px_rgb(0_0_0/0.04)] ring-1 ring-zinc-200/80 sm:p-6 dark:bg-zinc-900/60 dark:ring-white/[0.08]">
                  <div className="border-b border-zinc-100 pb-4 dark:border-white/[0.06]">
                    <h2 className="text-[16px] font-semibold text-zinc-900 dark:text-zinc-50">
                      API & Provider Connection
                    </h2>
                    <p className="mt-0.5 text-[13px] text-zinc-500 dark:text-zinc-400">
                      Use the built-in assistant for free, or plug in your own API key to talk directly to OpenAI, Anthropic, or Gemini.
                    </p>
                  </div>

                  {/* Provider selector */}
                  <div className="grid grid-cols-1 gap-2.5 py-5 sm:grid-cols-2">
                    {API_PROVIDERS.map((provider) => {
                      const selected = draft.api.provider === provider.value;
                      return (
                        <button
                          className={cn(
                            "flex items-start justify-between gap-2 rounded-xl p-3.5 text-left ring-1 transition-all",
                            selected
                              ? "bg-indigo-50/70 ring-indigo-500/40 dark:bg-indigo-500/10 dark:ring-indigo-400/40"
                              : "bg-zinc-50/60 ring-zinc-200/80 hover:bg-zinc-100/70 dark:bg-white/[0.02] dark:ring-white/[0.07] dark:hover:bg-white/[0.05]"
                          )}
                          key={provider.value}
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              api: { ...prev.api, provider: provider.value },
                            }))
                          }
                          type="button"
                        >
                          <div>
                            <div className="text-[13px] font-semibold text-zinc-900 dark:text-zinc-100">
                              {provider.label}
                            </div>
                            <p className="mt-0.5 text-[11.5px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                              {provider.description}
                            </p>
                          </div>
                          {selected && (
                            <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-white dark:bg-indigo-400 dark:text-zinc-950">
                              <Check className="size-2.5" strokeWidth={3} />
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {draft.api.provider !== "builtin" && (
                    <div className="space-y-5 border-t border-zinc-100 pt-5 dark:border-white/[0.06]">
                      {/* One-click endpoint presets for OpenAI-compatible APIs */}
                      {draft.api.provider === "openai" && (
                        <div>
                          <span className={labelClass}>Endpoint presets</span>
                          <div className="flex flex-wrap gap-1.5">
                            {OPENAI_COMPATIBLE_PRESETS.map((preset) => {
                              const active =
                                draft.api.baseUrl
                                  .trim()
                                  .replace(/\/+$/, "")
                                  .toLowerCase() ===
                                preset.baseUrl.toLowerCase();
                              return (
                                <button
                                  className={cn(
                                    "rounded-lg px-2.5 py-1.5 text-[12px] font-medium ring-1 transition-all",
                                    active
                                      ? "bg-zinc-900 text-white ring-zinc-900 dark:bg-white dark:text-zinc-900 dark:ring-white"
                                      : "bg-zinc-50 text-zinc-600 ring-zinc-200/80 hover:bg-zinc-100 hover:text-zinc-900 dark:bg-white/[0.03] dark:text-zinc-300 dark:ring-white/10 dark:hover:bg-white/[0.08]"
                                  )}
                                  key={preset.id}
                                  onClick={() => {
                                    setDraft((prev) => ({
                                      ...prev,
                                      api: {
                                        ...prev.api,
                                        baseUrl: preset.baseUrl,
                                        customModelId:
                                          prev.api.baseUrl
                                            .trim()
                                            .toLowerCase() ===
                                          preset.baseUrl.toLowerCase()
                                            ? prev.api.customModelId
                                            : preset.suggestedModel,
                                        discoveredModels: [],
                                      },
                                    }));
                                    setModelsStatus(null);
                                  }}
                                  type="button"
                                >
                                  {preset.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <div>
                        <label className={labelClass} htmlFor="apiKey">
                          {selectedProvider.label} API Key
                          {draft.api.provider === "openai" &&
                            isLocalEndpoint(draft.api.baseUrl) && (
                              <span className="ml-1.5 font-normal text-zinc-400">
                                (optional for local endpoints)
                              </span>
                            )}
                        </label>
                        <div className="relative">
                          <input
                            className={cn(inputClass, "pr-10 font-mono text-[13px]")}
                            id="apiKey"
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                api: { ...prev.api, apiKey: e.target.value },
                              }))
                            }
                            placeholder={selectedProvider.placeholderKey}
                            type={showKey ? "text" : "password"}
                            value={draft.api.apiKey}
                          />
                          <button
                            aria-label={showKey ? "Hide API key" : "Show API key"}
                            className="absolute top-1/2 right-2 flex size-7 -translate-y-1/2 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-white/[0.08] dark:hover:text-zinc-200"
                            onClick={() => setShowKey((v) => !v)}
                            type="button"
                          >
                            {showKey ? (
                              <EyeOff className="size-4" />
                            ) : (
                              <Eye className="size-4" />
                            )}
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                          <div className="mb-1.5 flex items-center justify-between gap-2">
                            <label
                              className="text-[12.5px] font-medium text-zinc-700 dark:text-zinc-300"
                              htmlFor="customModelId"
                            >
                              Model ID (any model)
                            </label>
                            <button
                              className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11.5px] font-medium text-indigo-600 transition-colors hover:bg-indigo-500/10 disabled:opacity-50 dark:text-indigo-400"
                              disabled={loadingModels}
                              onClick={() => void handleLoadModels()}
                              type="button"
                            >
                              {loadingModels ? (
                                <Loader2 className="size-3 animate-spin" />
                              ) : (
                                <RefreshCw className="size-3" />
                              )}
                              Load live models
                            </button>
                          </div>
                          <input
                            className={cn(inputClass, "font-mono text-[13px]")}
                            id="customModelId"
                            list="discovered-models-list"
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                api: {
                                  ...prev.api,
                                  customModelId: e.target.value,
                                },
                              }))
                            }
                            placeholder={selectedProvider.defaultModelId}
                            type="text"
                            value={draft.api.customModelId}
                          />
                          <datalist id="discovered-models-list">
                            {(draft.api.discoveredModels ?? []).map((id) => (
                              <option key={id} value={id} />
                            ))}
                          </datalist>
                          {modelsStatus && (
                            <p className="mt-1 text-[11.5px] text-zinc-500 dark:text-zinc-400">
                              {modelsStatus}
                            </p>
                          )}
                        </div>

                        {draft.api.provider === "openai" && (
                          <div>
                            <label className={labelClass} htmlFor="baseUrl">
                              Base URL
                            </label>
                            <input
                              className={cn(inputClass, "font-mono text-[13px]")}
                              id="baseUrl"
                              onChange={(e) =>
                                setDraft((prev) => ({
                                  ...prev,
                                  api: { ...prev.api, baseUrl: e.target.value },
                                }))
                              }
                              placeholder="https://api.openai.com/v1"
                              type="url"
                              value={draft.api.baseUrl}
                            />
                          </div>
                        )}
                      </div>

                      {/* Model-agnostic generation parameters */}
                      {draft.api.provider === "openai" && (
                        <div className="space-y-4 border-t border-zinc-100 pt-5 dark:border-white/[0.06]">
                          <div className="text-[13px] font-semibold text-zinc-900 dark:text-zinc-100">
                            Generation & Streaming
                          </div>
                          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                            <div>
                              <label className={labelClass} htmlFor="temperature">
                                Temperature
                              </label>
                              <input
                                className={cn(inputClass, "font-mono text-[13px]")}
                                id="temperature"
                                max={2}
                                min={0}
                                onChange={(e) => {
                                  const num = Number(e.target.value);
                                  setDraft((prev) => ({
                                    ...prev,
                                    api: {
                                      ...prev.api,
                                      temperature: Number.isFinite(num)
                                        ? num
                                        : 1,
                                    },
                                  }));
                                }}
                                step={0.1}
                                type="number"
                                value={draft.api.temperature ?? 1}
                              />
                            </div>
                            <div>
                              <label className={labelClass} htmlFor="topP">
                                Top P
                              </label>
                              <input
                                className={cn(inputClass, "font-mono text-[13px]")}
                                id="topP"
                                max={1}
                                min={0}
                                onChange={(e) => {
                                  const num = Number(e.target.value);
                                  setDraft((prev) => ({
                                    ...prev,
                                    api: {
                                      ...prev.api,
                                      topP: Number.isFinite(num) ? num : 1,
                                    },
                                  }));
                                }}
                                step={0.05}
                                type="number"
                                value={draft.api.topP ?? 1}
                              />
                            </div>
                            <div>
                              <label className={labelClass} htmlFor="maxTokens">
                                Max Tokens
                              </label>
                              <input
                                className={cn(inputClass, "font-mono text-[13px]")}
                                id="maxTokens"
                                max={16384}
                                min={128}
                                onChange={(e) => {
                                  const num = Number(e.target.value);
                                  setDraft((prev) => ({
                                    ...prev,
                                    api: {
                                      ...prev.api,
                                      maxTokens: Number.isFinite(num)
                                        ? Math.round(num)
                                        : 2048,
                                    },
                                  }));
                                }}
                                step={128}
                                type="number"
                                value={draft.api.maxTokens ?? 2048}
                              />
                            </div>
                          </div>

                          <div className="divide-y divide-zinc-100 dark:divide-white/[0.06]">
                            <SettingToggle
                              checked={draft.api.stream !== false}
                              description="Stream tokens and reasoning_content live via Server-Sent Events (text/event-stream)."
                              label="Real-time SSE streaming"
                              onChange={(checked) =>
                                setDraft((prev) => ({
                                  ...prev,
                                  api: { ...prev.api, stream: checked },
                                }))
                              }
                            />
                            <SettingToggle
                              checked={draft.api.sendReasoningEffort !== false}
                              description="Pass the composer's effort level as reasoning_effort (automatically skipped if a model doesn't support it)."
                              label="Send reasoning_effort parameter"
                              onChange={(checked) =>
                                setDraft((prev) => ({
                                  ...prev,
                                  api: {
                                    ...prev.api,
                                    sendReasoningEffort: checked,
                                  },
                                }))
                              }
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="mt-5 flex items-start gap-2.5 rounded-xl bg-zinc-50 p-3.5 text-[12px] leading-relaxed text-zinc-600 ring-1 ring-zinc-200/70 dark:bg-white/[0.03] dark:text-zinc-400 dark:ring-white/[0.06]">
                    <ShieldCheck className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span>
                      Your API key and profile information are stored strictly in this browser&apos;s{" "}
                      <code className="rounded bg-zinc-200/70 px-1 py-0.5 font-mono text-[11px] dark:bg-white/10">
                        localStorage
                      </code>
                      . Nothing is saved on an external server database.
                    </span>
                  </div>
                </section>
              )}

              {/* APPEARANCE & DATA TAB */}
              {activeTab === "data" && (
                <>
                  <section className="rounded-2xl bg-white p-5 shadow-[0_1px_2px_rgb(0_0_0/0.04)] ring-1 ring-zinc-200/80 sm:p-6 dark:bg-zinc-900/60 dark:ring-white/[0.08]">
                    <div className="flex items-center gap-2 border-b border-zinc-100 pb-4 dark:border-white/[0.06]">
                      <Palette className="size-4 text-zinc-500 dark:text-zinc-400" />
                      <h2 className="text-[16px] font-semibold text-zinc-900 dark:text-zinc-50">
                        Appearance
                      </h2>
                    </div>

                    <div className="py-5">
                      <label className={labelClass}>Theme</label>
                      <div className="grid grid-cols-3 gap-2.5">
                        {[
                          { id: "light", label: "Light", icon: Sun },
                          { id: "dark", label: "Dark", icon: Moon },
                          { id: "system", label: "System", icon: Monitor },
                        ].map((opt) => {
                          const Icon = opt.icon;
                          const active = (theme ?? "system") === opt.id;
                          return (
                            <button
                              className={cn(
                                "flex flex-col items-center gap-2 rounded-xl py-3.5 text-[13px] font-medium ring-1 transition-all",
                                active
                                  ? "bg-indigo-50/70 text-indigo-700 ring-indigo-500/40 dark:bg-indigo-500/10 dark:text-indigo-300 dark:ring-indigo-400/40"
                                  : "bg-zinc-50/70 text-zinc-600 ring-zinc-200/80 hover:bg-zinc-100 dark:bg-white/[0.02] dark:text-zinc-400 dark:ring-white/[0.07] dark:hover:bg-white/[0.06]"
                              )}
                              key={opt.id}
                              onClick={() => setTheme(opt.id)}
                              type="button"
                            >
                              <Icon className="size-4" />
                              <span>{opt.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="border-t border-zinc-100 pt-5 dark:border-white/[0.06]">
                      <label className={labelClass}>Message reading density</label>
                      <div className="grid grid-cols-2 gap-2.5">
                        {(["comfortable", "compact"] as const).map((density) => {
                          const active =
                            draft.preferences.fontDensity === density;
                          return (
                            <button
                              className={cn(
                                "rounded-xl px-4 py-3 text-left ring-1 transition-all",
                                active
                                  ? "bg-indigo-50/70 ring-indigo-500/40 dark:bg-indigo-500/10 dark:ring-indigo-400/40"
                                  : "bg-zinc-50/70 ring-zinc-200/80 hover:bg-zinc-100 dark:bg-white/[0.02] dark:ring-white/[0.07] dark:hover:bg-white/[0.06]"
                              )}
                              key={density}
                              onClick={() =>
                                setDraft((prev) => ({
                                  ...prev,
                                  preferences: {
                                    ...prev.preferences,
                                    fontDensity: density,
                                  },
                                }))
                              }
                              type="button"
                            >
                              <div className="text-[13px] font-semibold capitalize text-zinc-900 dark:text-zinc-100">
                                {density}
                              </div>
                              <div className="mt-0.5 text-[11.5px] text-zinc-500 dark:text-zinc-400">
                                {density === "comfortable"
                                  ? "Relaxed line height for reading"
                                  : "Tighter spacing to fit more on screen"}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </section>

                  <section className="rounded-2xl bg-white p-5 shadow-[0_1px_2px_rgb(0_0_0/0.04)] ring-1 ring-zinc-200/80 sm:p-6 dark:bg-zinc-900/60 dark:ring-white/[0.08]">
                    <div className="border-b border-zinc-100 pb-4 dark:border-white/[0.06]">
                      <h2 className="text-[16px] font-semibold text-zinc-900 dark:text-zinc-50">
                        Data Backup & Storage
                      </h2>
                      <p className="mt-0.5 text-[13px] text-zinc-500 dark:text-zinc-400">
                        Export or restore your complete profile, memories, settings, and chat history.
                      </p>
                    </div>

                    <div className="grid grid-cols-3 gap-3 py-5">
                      <div className="rounded-xl bg-zinc-50 p-3.5 text-center ring-1 ring-zinc-200/70 dark:bg-white/[0.03] dark:ring-white/[0.06]">
                        <div className="text-[20px] font-semibold tabular-nums text-zinc-900 dark:text-zinc-50">
                          {profileFieldsFilled}/7
                        </div>
                        <div className="mt-0.5 text-[11.5px] text-zinc-500 dark:text-zinc-400">
                          Profile fields
                        </div>
                      </div>
                      <div className="rounded-xl bg-zinc-50 p-3.5 text-center ring-1 ring-zinc-200/70 dark:bg-white/[0.03] dark:ring-white/[0.06]">
                        <div className="text-[20px] font-semibold tabular-nums text-zinc-900 dark:text-zinc-50">
                          {memories.length}
                        </div>
                        <div className="mt-0.5 text-[11.5px] text-zinc-500 dark:text-zinc-400">
                          Memories
                        </div>
                      </div>
                      <div className="rounded-xl bg-zinc-50 p-3.5 text-center ring-1 ring-zinc-200/70 dark:bg-white/[0.03] dark:ring-white/[0.06]">
                        <div className="text-[20px] font-semibold tabular-nums text-zinc-900 dark:text-zinc-50">
                          {conversations.length}
                        </div>
                        <div className="mt-0.5 text-[11.5px] text-zinc-500 dark:text-zinc-400">
                          Saved chats
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2.5 pb-5">
                      <button
                        className="inline-flex h-9 items-center gap-2 rounded-xl bg-zinc-900 px-3.5 text-[13px] font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
                        onClick={handleExport}
                        type="button"
                      >
                        <Download className="size-3.5" />
                        Export JSON backup
                      </button>

                      <input
                        accept="application/json"
                        className="sr-only"
                        onChange={handleImport}
                        ref={importInputRef}
                        type="file"
                      />
                      <button
                        className="inline-flex h-9 items-center gap-2 rounded-xl bg-white px-3.5 text-[13px] font-medium text-zinc-700 ring-1 ring-zinc-200/90 transition-colors hover:bg-zinc-50 dark:bg-zinc-900 dark:text-zinc-200 dark:ring-white/10 dark:hover:bg-zinc-800"
                        onClick={() => importInputRef.current?.click()}
                        type="button"
                      >
                        <Upload className="size-3.5" />
                        Import backup
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 border-t border-zinc-100 pt-5 dark:border-white/[0.06]">
                      {confirmClearChats ? (
                        <div className="flex items-center gap-2 rounded-xl bg-rose-50 px-3 py-1.5 ring-1 ring-rose-500/20 dark:bg-rose-500/10">
                          <AlertTriangle className="size-3.5 text-rose-600 dark:text-rose-400" />
                          <span className="text-[12px] text-rose-700 dark:text-rose-300">
                            Delete all chats?
                          </span>
                          <button
                            className="rounded-lg bg-rose-600 px-2.5 py-1 text-[11.5px] font-medium text-white hover:bg-rose-700"
                            onClick={() => {
                              clearConversations();
                              setConfirmClearChats(false);
                            }}
                            type="button"
                          >
                            Confirm
                          </button>
                          <button
                            className="rounded-lg px-2 py-1 text-[11.5px] text-zinc-600 hover:bg-black/5 dark:text-zinc-300 dark:hover:bg-white/10"
                            onClick={() => setConfirmClearChats(false)}
                            type="button"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-[13px] font-medium text-rose-600 ring-1 ring-rose-500/25 transition-colors hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10"
                          onClick={() => setConfirmClearChats(true)}
                          type="button"
                        >
                          <Trash2 className="size-3.5" />
                          Clear all chats
                        </button>
                      )}

                      {confirmReset ? (
                        <div className="flex items-center gap-2 rounded-xl bg-rose-50 px-3 py-1.5 ring-1 ring-rose-500/20 dark:bg-rose-500/10">
                          <AlertTriangle className="size-3.5 text-rose-600 dark:text-rose-400" />
                          <span className="text-[12px] text-rose-700 dark:text-rose-300">
                            Reset profile & preferences?
                          </span>
                          <button
                            className="rounded-lg bg-rose-600 px-2.5 py-1 text-[11.5px] font-medium text-white hover:bg-rose-700"
                            onClick={() => {
                              resetSettings();
                              setDraftOverride(null);
                              setConfirmReset(false);
                            }}
                            type="button"
                          >
                            Reset
                          </button>
                          <button
                            className="rounded-lg px-2 py-1 text-[11.5px] text-zinc-600 hover:bg-black/5 dark:text-zinc-300 dark:hover:bg-white/10"
                            onClick={() => setConfirmReset(false)}
                            type="button"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-[13px] font-medium text-zinc-600 ring-1 ring-zinc-200/90 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:ring-white/10 dark:hover:bg-white/[0.06]"
                          onClick={() => setConfirmReset(true)}
                          type="button"
                        >
                          <RotateCcw className="size-3.5" />
                          Reset settings
                        </button>
                      )}
                    </div>
                  </section>
                </>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      {/* Sticky Save Action Bar (appears when changes exist, or subtle on Profile/Preferences/API) */}
      <AnimatePresence>
        {isDirty && (
          <motion.div
            animate={{ opacity: 1, y: 0 }}
            className="fixed inset-x-0 bottom-4 z-40 flex justify-center px-4"
            exit={{ opacity: 0, y: 16 }}
            initial={{ opacity: 0, y: 16 }}
            transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
          >
            <div className="flex w-full max-w-xl items-center justify-between gap-3 rounded-2xl bg-zinc-900 px-4 py-2.5 text-white shadow-2xl ring-1 ring-white/15 dark:bg-zinc-100 dark:text-zinc-900 dark:ring-black/10">
              <span className="text-[13px] font-medium">
                You have unsaved changes
              </span>
              <div className="flex items-center gap-2">
                <button
                  className="rounded-lg px-3 py-1.5 text-[12.5px] font-medium text-zinc-300 transition-colors hover:bg-white/10 hover:text-white dark:text-zinc-600 dark:hover:bg-black/10 dark:hover:text-zinc-900"
                  onClick={handleDiscard}
                  type="button"
                >
                  Discard
                </button>
                <button
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-1.5 text-[12.5px] font-semibold text-zinc-900 transition-colors hover:bg-zinc-100 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800"
                  onClick={handleSave}
                  type="button"
                >
                  <Save className="size-3.5" />
                  Save changes
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
