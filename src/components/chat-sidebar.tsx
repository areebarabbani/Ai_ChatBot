"use client";

import {
  Check,
  Database,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  Settings,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useApp } from "@/components/app-provider";
import { UserAvatar } from "@/components/user-avatar";
import { formatRelativeTime } from "@/lib/storage";
import { getProviderDisplayName, isProviderReady } from "@/lib/types";
import { cn } from "@/lib/utils";

interface ChatSidebarProps {
  onCloseMobile?: () => void;
  className?: string;
}

export function ChatSidebar({ onCloseMobile, className }: ChatSidebarProps) {
  const {
    hydrated,
    settings,
    conversations,
    activeConversationId,
    setActiveConversationId,
    renameConversation,
    deleteConversation,
  } = useApp();

  const [query, setQuery] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.messages.some((m) => m.content.toLowerCase().includes(q))
    );
  }, [conversations, query]);

  const startRename = (id: string, currentTitle: string) => {
    setEditingId(id);
    setDraftTitle(currentTitle);
  };

  const commitRename = () => {
    if (editingId && draftTitle.trim()) {
      renameConversation(editingId, draftTitle);
    }
    setEditingId(null);
    setDraftTitle("");
  };

  const profileName =
    settings.profile.displayName.trim() ||
    settings.profile.fullName.trim() ||
    "Set up profile";
  const profileMeta =
    settings.profile.role.trim() ||
    settings.profile.email.trim() ||
    "Store your info in Settings";

  const providerLabel =
    settings.api.provider === "builtin"
      ? "Built-in"
      : isProviderReady(settings.api)
        ? getProviderDisplayName(settings.api)
        : "No key";

  return (
    <aside
      className={cn(
        "flex h-full w-[268px] shrink-0 flex-col border-r border-zinc-200/80 bg-zinc-50/80 dark:border-white/[0.07] dark:bg-zinc-950",
        className
      )}
    >
      {/* Brand header */}
      <div className="flex h-14 shrink-0 items-center justify-between px-3.5">
        <button
          className="flex items-center gap-2.5 rounded-lg px-1 py-1 text-left transition-colors hover:bg-zinc-200/60 dark:hover:bg-white/[0.06]"
          onClick={() => {
            setActiveConversationId(null);
            onCloseMobile?.();
          }}
          type="button"
        >
          <span className="flex size-7 items-center justify-center rounded-lg bg-zinc-900 text-white shadow-xs dark:bg-white dark:text-zinc-900">
            <Sparkles className="size-3.5" />
          </span>
          <span className="text-[14px] font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
            NovaChat
          </span>
        </button>
        {onCloseMobile && (
          <button
            aria-label="Close sidebar"
            className="flex size-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900 lg:hidden dark:text-zinc-400 dark:hover:bg-white/[0.08] dark:hover:text-white"
            onClick={onCloseMobile}
            type="button"
          >
            <X className="size-4" />
          </button>
        )}
      </div>

      {/* New chat & Knowledge Base */}
      <div className="space-y-1.5 px-3 pb-2.5">
        <button
          className="flex h-9 w-full items-center gap-2 rounded-xl bg-white px-3 text-[13px] font-medium text-zinc-800 shadow-[0_1px_2px_rgb(0_0_0/0.04)] ring-1 ring-zinc-200/90 transition-all hover:bg-zinc-50 hover:ring-zinc-300 dark:bg-zinc-900 dark:text-zinc-100 dark:ring-white/10 dark:hover:bg-zinc-800"
          onClick={() => {
            setActiveConversationId(null);
            onCloseMobile?.();
          }}
          type="button"
        >
          <Plus className="size-4 text-zinc-500 dark:text-zinc-400" />
          <span>New chat</span>
        </button>
        <Link
          className="flex h-9 w-full items-center justify-between rounded-xl px-3 text-[13px] font-medium text-zinc-600 ring-1 ring-transparent transition-all hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-white/[0.06] dark:hover:text-white"
          href="/knowledge-base"
          onClick={() => onCloseMobile?.()}
        >
          <span className="flex items-center gap-2">
            <Database className="size-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Knowledge Base</span>
          </span>
          <span className="rounded-full bg-emerald-500/10 px-1.5 py-0.5 text-[9.5px] font-medium text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300">
            Local
          </span>
        </Link>
      </div>

      {/* Search */}
      <div className="px-3 pb-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-zinc-400 dark:text-zinc-500" />
          <input
            aria-label="Search chats"
            className="h-8 w-full rounded-lg bg-zinc-200/50 pr-2.5 pl-8 text-[12.5px] text-zinc-800 placeholder:text-zinc-400 outline-hidden transition-colors focus:bg-white focus:ring-1 focus:ring-zinc-300 dark:bg-white/[0.05] dark:text-zinc-200 dark:placeholder:text-zinc-500 dark:focus:bg-zinc-900 dark:focus:ring-white/15"
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search conversations..."
            type="text"
            value={query}
          />
        </div>
      </div>

      {/* Conversations list */}
      <div className="min-h-0 flex-1 overflow-y-auto px-2.5 pb-3">
        <div className="px-2 pb-1.5 text-[11px] font-medium uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
          {hydrated ? `History (${filtered.length})` : "History"}
        </div>

        {!hydrated ? (
          <div className="space-y-1.5 px-1">
            {[0, 1, 2].map((i) => (
              <div
                className="h-9 animate-pulse rounded-lg bg-zinc-200/60 dark:bg-white/[0.05]"
                key={i}
              />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-2.5 py-6 text-center text-[12.5px] text-zinc-400 dark:text-zinc-500">
            {query.trim()
              ? "No matching chats found."
              : "Your conversations will appear here."}
          </div>
        ) : (
          <ul className="space-y-0.5">
            {filtered.map((convo) => {
              const isActive = convo.id === activeConversationId;
              const isEditing = editingId === convo.id;
              return (
                <li
                  className={cn(
                    "group relative flex items-center rounded-lg transition-colors",
                    isActive
                      ? "bg-zinc-200/80 text-zinc-900 dark:bg-white/[0.1] dark:text-white"
                      : "text-zinc-600 hover:bg-zinc-200/50 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-zinc-100"
                  )}
                  key={convo.id}
                >
                  {isEditing ? (
                    <div className="flex w-full items-center gap-1 px-2 py-1.5">
                      <input
                        autoFocus
                        className="min-w-0 flex-1 rounded bg-white px-1.5 py-0.5 text-[12.5px] text-zinc-900 ring-1 ring-zinc-300 outline-hidden dark:bg-zinc-800 dark:text-white dark:ring-white/20"
                        onChange={(e) => setDraftTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") commitRename();
                          if (e.key === "Escape") setEditingId(null);
                        }}
                        type="text"
                        value={draftTitle}
                      />
                      <button
                        aria-label="Save title"
                        className="flex size-6 items-center justify-center rounded text-emerald-600 hover:bg-emerald-500/10 dark:text-emerald-400"
                        onClick={commitRename}
                        type="button"
                      >
                        <Check className="size-3.5" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <button
                        className="flex min-w-0 flex-1 items-center gap-2 px-2.5 py-2 text-left"
                        onClick={() => {
                          setActiveConversationId(convo.id);
                          onCloseMobile?.();
                        }}
                        type="button"
                      >
                        <MessageSquare className="size-3.5 shrink-0 opacity-60" />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[13px] font-medium leading-tight">
                            {convo.title}
                          </div>
                          <div className="mt-0.5 text-[10.5px] text-zinc-400 dark:text-zinc-500">
                            {convo.messages.length} msg ·{" "}
                            {formatRelativeTime(convo.updatedAt)}
                          </div>
                        </div>
                      </button>
                      <div className="mr-1.5 flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                        <button
                          aria-label="Rename chat"
                          className="flex size-6 items-center justify-center rounded text-zinc-400 hover:bg-zinc-300/60 hover:text-zinc-800 dark:hover:bg-white/10 dark:hover:text-white"
                          onClick={() => startRename(convo.id, convo.title)}
                          type="button"
                        >
                          <Pencil className="size-3" />
                        </button>
                        <button
                          aria-label="Delete chat"
                          className="flex size-6 items-center justify-center rounded text-zinc-400 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400"
                          onClick={() => deleteConversation(convo.id)}
                          type="button"
                        >
                          <Trash2 className="size-3" />
                        </button>
                      </div>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Stored User Profile Footer -> Settings */}
      <div className="shrink-0 border-t border-zinc-200/80 p-2.5 dark:border-white/[0.07]">
        <Link
          className="group flex items-center gap-2.5 rounded-xl p-2 transition-colors hover:bg-zinc-200/60 dark:hover:bg-white/[0.06]"
          href="/settings"
          onClick={() => onCloseMobile?.()}
        >
          <UserAvatar profile={settings.profile} size="md" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[13px] font-medium text-zinc-900 dark:text-zinc-100">
                {profileName}
              </span>
              <span className="shrink-0 rounded-full bg-zinc-200/80 px-1.5 py-0.5 text-[9.5px] font-medium text-zinc-600 dark:bg-white/[0.08] dark:text-zinc-300">
                {providerLabel}
              </span>
            </div>
            <div className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
              {profileMeta}
            </div>
          </div>
          <Settings className="size-4 shrink-0 text-zinc-400 transition-transform duration-200 group-hover:rotate-45 group-hover:text-zinc-700 dark:text-zinc-500 dark:group-hover:text-zinc-200" />
        </Link>
      </div>
    </aside>
  );
}
