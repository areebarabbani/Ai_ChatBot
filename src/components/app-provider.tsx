"use client";

import { AnimatePresence, motion } from "motion/react";
import { Check, Info, X } from "lucide-react";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { MemoryItem } from "@/components/kokonutui/ai-memory";
import {
  createId,
  loadConversations,
  loadMemories,
  loadSettings,
  saveConversations,
  saveMemories,
  saveSettings,
  STORAGE_KEYS,
} from "@/lib/storage";
import {
  type AppBackupData,
  type ChatMessage,
  type Conversation,
  DEFAULT_MEMORIES,
  DEFAULT_SETTINGS,
  type MessageFeedback,
  type UserSettings,
} from "@/lib/types";

interface ToastItem {
  id: string;
  message: string;
  variant: "success" | "info" | "error";
}

interface AppContextValue {
  hydrated: boolean;
  settings: UserSettings;
  updateSettings: (next: UserSettings) => void;
  resetSettings: () => void;
  memories: MemoryItem[];
  addMemory: (memory: Omit<MemoryItem, "id" | "saved"> & { saved?: string }) => MemoryItem;
  editMemory: (memory: MemoryItem) => void;
  forgetMemory: (id: string) => void;
  setMemories: (memories: MemoryItem[]) => void;
  conversations: Conversation[];
  activeConversationId: string | null;
  activeConversation: Conversation | null;
  setActiveConversationId: (id: string | null) => void;
  createConversation: (firstTitle?: string) => Conversation;
  appendMessage: (conversationId: string, message: ChatMessage) => void;
  updateMessage: (
    conversationId: string,
    messageId: string,
    updater: (msg: ChatMessage) => ChatMessage
  ) => void;
  setMessageFeedback: (
    conversationId: string,
    messageId: string,
    feedback: MessageFeedback
  ) => void;
  compactConversation: (conversationId: string) => void;
  renameConversation: (conversationId: string, title: string) => void;
  deleteConversation: (conversationId: string) => void;
  clearConversations: () => void;
  exportBackup: () => AppBackupData;
  importBackup: (data: AppBackupData) => void;
  toast: (message: string, variant?: ToastItem["variant"]) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function makeTitle(text: string): string {
  const clean = text.trim().replace(/\s+/g, " ");
  if (!clean) return "New chat";
  return clean.length > 42 ? `${clean.slice(0, 42).trim()}…` : clean;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [memories, setMemoriesState] = useState<MemoryItem[]>(DEFAULT_MEMORIES);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(
    null
  );
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // Hydrate persisted state cleanly on client mount
  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      setSettings(loadSettings());
      setMemoriesState(loadMemories());
      setConversations(loadConversations());
      setHydrated(true);
    });
    return () => window.cancelAnimationFrame(id);
  }, []);

  // Sync changes across browser tabs
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEYS.settings) {
        setSettings(loadSettings());
      } else if (e.key === STORAGE_KEYS.memories) {
        setMemoriesState(loadMemories());
      } else if (e.key === STORAGE_KEYS.conversations) {
        setConversations(loadConversations());
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const toast = useCallback(
    (message: string, variant: ToastItem["variant"] = "success") => {
      const id = createId("toast");
      setToasts((prev) => [...prev.slice(-2), { id, message, variant }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 3200);
    },
    []
  );

  const updateSettings = useCallback((next: UserSettings) => {
    const stamped: UserSettings = {
      ...next,
      updatedAt: new Date().toISOString(),
    };
    setSettings(stamped);
    saveSettings(stamped);
  }, []);

  const resetSettings = useCallback(() => {
    setSettings(DEFAULT_SETTINGS);
    saveSettings(DEFAULT_SETTINGS);
    toast("Settings reset to defaults", "info");
  }, [toast]);

  const setMemories = useCallback((next: MemoryItem[]) => {
    setMemoriesState(next);
    saveMemories(next);
  }, []);

  const addMemory = useCallback(
    (memory: Omit<MemoryItem, "id" | "saved"> & { saved?: string }) => {
      const item: MemoryItem = {
        id: createId("mem"),
        text: memory.text.trim(),
        group: memory.group.trim() || "About you",
        saved: memory.saved ?? "Today",
      };
      setMemoriesState((prev) => {
        const next = [item, ...prev];
        saveMemories(next);
        return next;
      });
      return item;
    },
    []
  );

  const editMemory = useCallback((memory: MemoryItem) => {
    setMemoriesState((prev) => {
      const next = prev.map((m) => (m.id === memory.id ? memory : m));
      saveMemories(next);
      return next;
    });
  }, []);

  const forgetMemory = useCallback((id: string) => {
    setMemoriesState((prev) => {
      const next = prev.filter((m) => m.id !== id);
      saveMemories(next);
      return next;
    });
  }, []);

  const persistConversations = useCallback(
    (next: Conversation[], autoSave: boolean) => {
      if (autoSave) {
        saveConversations(next);
      }
    },
    []
  );

  const createConversation = useCallback(
    (firstTitle = "New chat") => {
      const now = new Date().toISOString();
      const convo: Conversation = {
        id: createId("chat"),
        title: makeTitle(firstTitle),
        createdAt: now,
        updatedAt: now,
        messages: [],
      };
      setConversations((prev) => {
        const next = [convo, ...prev];
        persistConversations(next, settings.preferences.autoSaveChats);
        return next;
      });
      setActiveConversationId(convo.id);
      return convo;
    },
    [persistConversations, settings.preferences.autoSaveChats]
  );

  const appendMessage = useCallback(
    (conversationId: string, message: ChatMessage) => {
      setConversations((prev) => {
        const exists = prev.some((c) => c.id === conversationId);
        let next: Conversation[];
        if (!exists) {
          const now = new Date().toISOString();
          const newConvo: Conversation = {
            id: conversationId,
            title: message.role === "user" ? makeTitle(message.content) : "New chat",
            createdAt: now,
            updatedAt: now,
            messages: [message],
          };
          next = [newConvo, ...prev];
        } else {
          next = prev.map((c) => {
            if (c.id !== conversationId) return c;
            const shouldTitle =
              c.messages.length === 0 &&
              message.role === "user" &&
              (c.title === "New chat" || !c.title);
            return {
              ...c,
              title: shouldTitle ? makeTitle(message.content) : c.title,
              updatedAt: new Date().toISOString(),
              messages: [...c.messages, message],
            };
          });
        }
        persistConversations(next, settings.preferences.autoSaveChats);
        return next;
      });
    },
    [persistConversations, settings.preferences.autoSaveChats]
  );

  const updateMessage = useCallback(
    (
      conversationId: string,
      messageId: string,
      updater: (msg: ChatMessage) => ChatMessage
    ) => {
      setConversations((prev) => {
        const next = prev.map((c) => {
          if (c.id !== conversationId) return c;
          return {
            ...c,
            updatedAt: new Date().toISOString(),
            messages: c.messages.map((m) =>
              m.id === messageId ? updater(m) : m
            ),
          };
        });
        persistConversations(next, settings.preferences.autoSaveChats);
        return next;
      });
    },
    [persistConversations, settings.preferences.autoSaveChats]
  );

  const setMessageFeedback = useCallback(
    (
      conversationId: string,
      messageId: string,
      feedback: MessageFeedback
    ) => {
      updateMessage(conversationId, messageId, (msg) => ({ ...msg, feedback }));
    },
    [updateMessage]
  );

  const compactConversation = useCallback(
    (conversationId: string) => {
      setConversations((prev) => {
        const next = prev.map((c) => {
          if (c.id !== conversationId || c.messages.length <= 2) return c;
          const kept = c.messages.slice(-2);
          const olderCount = c.messages.length - 2;
          const olderTopics = c.messages
            .slice(0, olderCount)
            .filter((m) => m.role === "user")
            .map((m) => m.content.slice(0, 60))
            .join("; ");
          return {
            ...c,
            updatedAt: new Date().toISOString(),
            compactedSummary: `Compacted ${olderCount} earlier messages. Topics covered: ${olderTopics}`,
            messages: kept,
          };
        });
        persistConversations(next, settings.preferences.autoSaveChats);
        return next;
      });
      toast("Conversation context compacted", "info");
    },
    [persistConversations, settings.preferences.autoSaveChats, toast]
  );

  const renameConversation = useCallback(
    (conversationId: string, title: string) => {
      const clean = title.trim();
      if (!clean) return;
      setConversations((prev) => {
        const next = prev.map((c) =>
          c.id === conversationId
            ? { ...c, title: clean, updatedAt: new Date().toISOString() }
            : c
        );
        persistConversations(next, settings.preferences.autoSaveChats);
        return next;
      });
    },
    [persistConversations, settings.preferences.autoSaveChats]
  );

  const deleteConversation = useCallback(
    (conversationId: string) => {
      setConversations((prev) => {
        const next = prev.filter((c) => c.id !== conversationId);
        persistConversations(next, settings.preferences.autoSaveChats);
        return next;
      });
      setActiveConversationId((curr) =>
        curr === conversationId ? null : curr
      );
      toast("Chat deleted", "info");
    },
    [persistConversations, settings.preferences.autoSaveChats, toast]
  );

  const clearConversations = useCallback(() => {
    setConversations([]);
    setActiveConversationId(null);
    saveConversations([]);
    toast("All chats cleared", "info");
  }, [toast]);

  const exportBackup = useCallback((): AppBackupData => {
    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      settings,
      memories,
      conversations,
    };
  }, [settings, memories, conversations]);

  const importBackup = useCallback(
    (data: AppBackupData) => {
      if (data.settings) {
        const merged: UserSettings = {
          profile: { ...DEFAULT_SETTINGS.profile, ...data.settings.profile },
          preferences: {
            ...DEFAULT_SETTINGS.preferences,
            ...data.settings.preferences,
          },
          api: { ...DEFAULT_SETTINGS.api, ...data.settings.api },
          updatedAt: new Date().toISOString(),
        };
        setSettings(merged);
        saveSettings(merged);
      }
      if (Array.isArray(data.memories)) {
        setMemoriesState(data.memories);
        saveMemories(data.memories);
      }
      if (Array.isArray(data.conversations)) {
        setConversations(data.conversations);
        saveConversations(data.conversations);
        setActiveConversationId(data.conversations[0]?.id ?? null);
      }
      toast("Backup restored successfully");
    },
    [toast]
  );

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) ?? null,
    [conversations, activeConversationId]
  );

  const value = useMemo<AppContextValue>(
    () => ({
      hydrated,
      settings,
      updateSettings,
      resetSettings,
      memories,
      addMemory,
      editMemory,
      forgetMemory,
      setMemories,
      conversations,
      activeConversationId,
      activeConversation,
      setActiveConversationId,
      createConversation,
      appendMessage,
      updateMessage,
      setMessageFeedback,
      compactConversation,
      renameConversation,
      deleteConversation,
      clearConversations,
      exportBackup,
      importBackup,
      toast,
    }),
    [
      hydrated,
      settings,
      updateSettings,
      resetSettings,
      memories,
      addMemory,
      editMemory,
      forgetMemory,
      setMemories,
      conversations,
      activeConversationId,
      activeConversation,
      createConversation,
      appendMessage,
      updateMessage,
      setMessageFeedback,
      compactConversation,
      renameConversation,
      deleteConversation,
      clearConversations,
      exportBackup,
      importBackup,
      toast,
    ]
  );

  return (
    <AppContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed top-16 right-4 z-50 flex flex-col gap-2"
      >
        <AnimatePresence>
          {toasts.map((item) => (
            <motion.div
              animate={{ opacity: 1, y: 0, scale: 1 }}
              className="pointer-events-auto flex items-center gap-2.5 rounded-xl bg-zinc-900 px-3.5 py-2.5 text-[13px] font-medium text-white shadow-lg ring-1 ring-white/10 dark:bg-white dark:text-zinc-900 dark:ring-black/10"
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              key={item.id}
              transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
            >
              {item.variant === "success" && (
                <Check className="size-3.5 text-emerald-400 dark:text-emerald-600" />
              )}
              {item.variant === "info" && (
                <Info className="size-3.5 text-sky-400 dark:text-sky-600" />
              )}
              {item.variant === "error" && (
                <X className="size-3.5 text-rose-400 dark:text-rose-600" />
              )}
              <span>{item.message}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error("useApp must be used inside <AppProvider>");
  }
  return ctx;
}
