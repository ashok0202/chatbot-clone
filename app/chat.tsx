"use client";

import {
  Conversation,
  ConversationContent,
  ConversationDownload,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import {
  Message,
  MessageAction,
  MessageActions,
  MessageContent,
  MessageResponse,
} from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputBody,
  PromptInputFooter,
  type PromptInputMessage,
  PromptInputSelect,
  PromptInputSelectContent,
  PromptInputSelectItem,
  PromptInputSelectTrigger,
  PromptInputSelectValue,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
} from "@/components/ai-elements/prompt-input";
import {
  Reasoning,
  ReasoningContent,
  ReasoningTrigger,
} from "@/components/ai-elements/reasoning";
import { Shimmer } from "@/components/ai-elements/shimmer";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/sonner";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useChat } from "@ai-sdk/react";
import { generateId, type UIMessage } from "ai";
import {
  BotIcon,
  CheckIcon,
  CopyIcon,
  MenuIcon,
  MoonIcon,
  PanelLeftIcon,
  PencilIcon,
  PlusIcon,
  RefreshCcwIcon,
  RefreshCwIcon,
  SquarePenIcon,
  SunIcon,
  Trash2Icon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

/* -------------------------------------------------------------------------- */
/*  Types & constants                                                          */
/* -------------------------------------------------------------------------- */

interface SessionSummary {
  id: string;
  title: string;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
}

const MODELS = [
  { id: "gemini-2.5-flash", name: "Gemini 2.5 Flash" },
  { id: "gemini-2.5-pro", name: "Gemini 2.5 Pro" },
  { id: "gemini-3-flash-preview", name: "Gemini 3 Flash" },
] as const;

const THEME_KEY = "ai-chat-theme";
const SIDEBAR_KEY = "ai-chat-sidebar";

/* -------------------------------------------------------------------------- */
/*  Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function getMessageText(message: UIMessage): string {
  return message.parts
    .filter(
      (part): part is Extract<UIMessage["parts"][number], { type: "text" }> =>
        part.type === "text",
    )
    .map((part) => part.text)
    .join("\n");
}

/** Group sessions into Today / Yesterday / Previous 7 days / Older. */
function groupSessions(sessions: SessionSummary[]) {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const day = 86_400_000;
  const today = startOfToday.getTime();

  const groups: { label: string; items: SessionSummary[] }[] = [
    { label: "Today", items: [] },
    { label: "Yesterday", items: [] },
    { label: "Previous 7 days", items: [] },
    { label: "Older", items: [] },
  ];

  const sorted = [...sessions].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  );

  for (const session of sorted) {
    const t = new Date(session.updatedAt).getTime();
    if (t >= today) groups[0].items.push(session);
    else if (t >= today - day) groups[1].items.push(session);
    else if (t >= today - 7 * day) groups[2].items.push(session);
    else groups[3].items.push(session);
  }

  return groups.filter((g) => g.items.length > 0);
}

/* -------------------------------------------------------------------------- */
/*  Hooks                                                                      */
/* -------------------------------------------------------------------------- */

function useTheme() {
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    const saved = window.localStorage.getItem(THEME_KEY);
    const dark =
      saved === "dark" ||
      (!saved && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.classList.toggle("dark", dark);
    setIsDark(dark);
  }, []);

  const toggle = useCallback(() => {
    setIsDark((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle("dark", next);
      window.localStorage.setItem(THEME_KEY, next ? "dark" : "light");
      return next;
    });
  }, []);

  return { isDark, toggle };
}

function useSessions() {
  const [sessions, setSessions] = useState<SessionSummary[]>([]);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/sessions");
      if (!res.ok) return;
      const data = (await res.json()) as { sessions?: SessionSummary[] };
      if (Array.isArray(data.sessions)) setSessions(data.sessions);
    } catch {
      // Non-fatal: list refreshes again after the next message
    }
  }, []);

  const remove = useCallback(async (sessionId: string) => {
    const res = await fetch(
      `/api/sessions?chat=${encodeURIComponent(sessionId)}`,
      { method: "DELETE" },
    );
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      throw new Error(body?.error ?? `Failed to delete chat (${res.status})`);
    }
    setSessions((prev) => prev.filter((s) => s.id !== sessionId));
  }, []);

  return { sessions, refresh, remove };
}

/* -------------------------------------------------------------------------- */
/*  Empty state                                                                */
/* -------------------------------------------------------------------------- */

function WelcomeState() {
  return (
    <div className="flex min-h-[50vh] flex-1 flex-col items-center justify-center gap-4 text-center">
      <div className="flex size-12 items-center justify-center rounded-full border border-border bg-muted/50">
        <BotIcon className="size-5 text-primary" />
      </div>
      <div className="space-y-1.5">
        <h2 className="text-xl font-semibold tracking-tight">
          How can I help you today?
        </h2>
        <p className="mx-auto max-w-sm text-sm text-muted-foreground">
          Ask a question, write code, or plan something. Your chats are saved
          automatically.
        </p>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  User message editor                                                        */
/* -------------------------------------------------------------------------- */

interface UserMessageEditorProps {
  initialText: string;
  onCancel: () => void;
  onSave: (text: string) => void;
}

function UserMessageEditor({
  initialText,
  onCancel,
  onSave,
}: Readonly<UserMessageEditorProps>) {
  const [value, setValue] = useState(initialText);
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);

  const canSave =
    value.trim().length > 0 && value.trim() !== initialText.trim();

  const submit = () => {
    if (canSave) onSave(value.trim());
  };

  return (
    <div className="flex w-full min-w-[min(28rem,70vw)] flex-col gap-2">
      <Textarea
        aria-label="Edit message"
        className="max-h-60 min-h-20 resize-none bg-background"
        onChange={(e) => setValue(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") onCancel();
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            submit();
          }
        }}
        ref={ref}
        value={value}
      />
      <div className="flex justify-end gap-2">
        <Button onClick={onCancel} size="sm" type="button" variant="outline">
          Cancel
        </Button>
        <Button disabled={!canSave} onClick={submit} size="sm" type="button">
          Save & send
        </Button>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Sidebar                                                                    */
/* -------------------------------------------------------------------------- */

interface SidebarProps {
  activeId: string;
  sessions: SessionSummary[];
  onNewChat: () => void;
  onSelect: (id: string) => void;
  onDelete: (session: SessionSummary) => void;
  onClose: () => void;
}

const SidebarContent = memo(function SidebarContent({
  activeId,
  sessions,
  onNewChat,
  onSelect,
  onDelete,
  onClose,
}: SidebarProps) {
  const groups = useMemo(() => groupSessions(sessions), [sessions]);

  return (
    <div className="flex h-full w-64 flex-col bg-sidebar text-sidebar-foreground">
      {/* Top bar: close + new chat */}
      <div className="flex items-center justify-between px-2 py-2">
        <Button
          aria-label="Close sidebar"
          onClick={onClose}
          size="icon-sm"
          type="button"
          variant="ghost"
        >
          <PanelLeftIcon className="size-4" />
        </Button>
        <Button
          aria-label="New chat"
          onClick={onNewChat}
          size="icon-sm"
          type="button"
          variant="ghost"
        >
          <SquarePenIcon className="size-4" />
        </Button>
      </div>

      <div className="px-2 pb-2">
        <Button
          className="w-full justify-start gap-2"
          onClick={onNewChat}
          type="button"
          variant="outline"
        >
          <PlusIcon className="size-4" />
          New chat
        </Button>
      </div>

      {/* Chat list */}
      <nav
        aria-label="Chat history"
        className="flex-1 overflow-y-auto px-2 pb-3"
      >
        {groups.length === 0 ? (
          <p className="px-2 py-6 text-center text-xs text-muted-foreground">
            Your chats will appear here.
          </p>
        ) : (
          groups.map((group) => (
            <section className="mb-3" key={group.label}>
              <h2 className="px-2 pt-2 pb-1 text-xs font-medium text-muted-foreground">
                {group.label}
              </h2>
              <ul className="flex flex-col gap-0.5">
                {group.items.map((session) => {
                  const active = session.id === activeId;
                  return (
                    <li
                      className={cn(
                        "group flex items-center rounded-lg transition-colors",
                        active
                          ? "bg-sidebar-accent text-sidebar-accent-foreground"
                          : "text-sidebar-foreground/80 hover:bg-sidebar-accent/60",
                      )}
                      key={session.id}
                    >
                      <button
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "min-w-0 flex-1 truncate rounded-lg px-2.5 py-2 text-left text-sm",
                          "focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                          active && "font-medium",
                        )}
                        onClick={() => onSelect(session.id)}
                        title={session.title}
                        type="button"
                      >
                        {session.title || "Untitled chat"}
                      </button>

                      <Button
                        aria-label={`Delete chat ${session.title}`}
                        className={cn(
                          "mr-1 size-6 shrink-0 text-muted-foreground hover:text-destructive",
                          "opacity-0 group-hover:opacity-100 focus-visible:opacity-100",
                          "max-md:opacity-100",
                          active && "opacity-100",
                        )}
                        onClick={() => onDelete(session)}
                        size="icon-xs"
                        type="button"
                        variant="ghost"
                      >
                        <Trash2Icon className="size-3.5" />
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
      </nav>
    </div>
  );
});

/* -------------------------------------------------------------------------- */
/*  Chat                                                                       */
/* -------------------------------------------------------------------------- */

export default function Chat({ id }: Readonly<{ id: string }>) {
  const router = useRouter();
  const { isDark, toggle: toggleTheme } = useTheme();
  const {
    sessions,
    refresh: refreshSessions,
    remove: removeSession,
  } = useSessions();

  const [input, setInput] = useState("");
  const [selectedModel, setSelectedModel] = useState<string>(MODELS[0].id);
  const [isHistoryLoading, setIsHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true); // desktop
  const [drawerOpen, setDrawerOpen] = useState(false); // mobile
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<SessionSummary | null>(
    null,
  );
  const [isDeleting, setIsDeleting] = useState(false);
  const copyTimer = useRef<number | undefined>(undefined);
  const [editingId, setEditingId] = useState<string | null>(null);

  const {
    messages,
    sendMessage,
    setMessages,
    status,
    stop,
    regenerate,
    error,
    clearError,
  } = useChat({
    id,
    onFinish: () => {
      void refreshSessions();
    },
  });

  const isGenerating = status === "submitted" || status === "streaming";

  /* ----- Persist sidebar preference ----- */
  useEffect(() => {
    const saved = window.localStorage.getItem(SIDEBAR_KEY);
    if (saved !== null) setSidebarOpen(saved === "open");
  }, []);

  const toggleSidebar = useCallback(() => {
    setSidebarOpen((prev) => {
      window.localStorage.setItem(SIDEBAR_KEY, prev ? "closed" : "open");
      return !prev;
    });
  }, []);

  /* ----- Close mobile drawer with Escape ----- */
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawerOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerOpen]);

  /* ----- Keep URL in sync with the active chat ----- */
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("chat") !== id) {
      url.searchParams.set("chat", id);
      window.history.replaceState(null, "", url.toString());
    }
  }, [id]);

  /* ----- Load persisted messages ----- */
  useEffect(() => {
    let cancelled = false;
    setIsHistoryLoading(true);
    setHistoryError(null);

    fetch(`/api/messages?chat=${encodeURIComponent(id)}`)
      .then(async (res) => {
        if (!res.ok)
          throw new Error(`Failed to load conversation (${res.status})`);
        return (await res.json()) as { messages?: UIMessage[] };
      })
      .then((data) => {
        if (cancelled) return;
        setMessages(Array.isArray(data.messages) ? data.messages : []);
        setIsHistoryLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setHistoryError(
          err instanceof Error
            ? err.message
            : "Unable to restore conversation history.",
        );
        setIsHistoryLoading(false);
      });

    void refreshSessions();
    return () => {
      cancelled = true;
    };
  }, [id, setMessages, refreshSessions]);

  useEffect(() => () => window.clearTimeout(copyTimer.current), []);

  /* ----- Actions ----- */
  const send = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || isGenerating) return;
      clearError();
      void sendMessage({ text: trimmed }, { body: { model: selectedModel } });
    },
    [isGenerating, clearError, sendMessage, selectedModel],
  );

  const handleSubmit = useCallback(
    (message: PromptInputMessage) => {
      send(message.text);
      setInput("");
    },
    [send],
  );

  const goToChat = useCallback(
    (chatId: string) => {
      setDrawerOpen(false);
      if (chatId !== id) router.push(`/?chat=${encodeURIComponent(chatId)}`);
    },
    [id, router],
  );

  const handleNewChat = useCallback(() => {
    goToChat(generateId());
  }, [goToChat]);

  const handleConfirmDelete = useCallback(async () => {
    if (!pendingDelete || isDeleting) return;
    setIsDeleting(true);
    try {
      await removeSession(pendingDelete.id);
      toast.success("Chat deleted");
      const deletedActive = pendingDelete.id === id;
      setPendingDelete(null);
      if (deletedActive) goToChat(generateId());
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to delete chat.",
      );
    } finally {
      setIsDeleting(false);
    }
  }, [pendingDelete, isDeleting, removeSession, id, goToChat]);

  const handleCopy = useCallback(async (message: UIMessage) => {
    const text = getMessageText(message);
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(message.id);
      window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopiedId(null), 1500);
    } catch {
      toast.error("Couldn't copy to clipboard.");
    }
  }, []);

  // Replace the edited message, drop everything after it, then re-answer
  const handleSaveEdit = useCallback(
    (messageId: string, text: string) => {
      if (isGenerating) return;
      clearError();
      setEditingId(null);
      void sendMessage({ text, messageId }, { body: { model: selectedModel } });
    },
    [isGenerating, clearError, sendMessage, selectedModel],
  );

  // Re-run the answer for an existing user message without changing it
  const handleResend = useCallback(
    (messageId: string) => {
      if (isGenerating) return;
      clearError();
      void regenerate({ messageId, body: { model: selectedModel } });
    },
    [isGenerating, clearError, regenerate, selectedModel],
  );

  const lastMessage = messages.at(-1);
  const showThinking =
    status === "submitted" ||
    (status === "streaming" &&
      lastMessage?.role === "assistant" &&
      lastMessage.parts.every(
        (p) => p.type !== "text" && p.type !== "reasoning",
      ));

  const sidebar = (
    <SidebarContent
      activeId={id}
      onClose={() => {
        setDrawerOpen(false);
        if (sidebarOpen) toggleSidebar();
      }}
      onDelete={setPendingDelete}
      onNewChat={handleNewChat}
      onSelect={goToChat}
      sessions={sessions}
    />
  );

  /* ---------------------------------------------------------------------- */

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-background text-foreground">
      {/* Desktop sidebar: width animates, inner content keeps fixed width */}
      <aside
        aria-hidden={!sidebarOpen}
        className={cn(
          "hidden shrink-0 overflow-hidden border-r border-border transition-[width] duration-200 md:block",
          sidebarOpen ? "w-64" : "w-0 border-r-0",
        )}
        inert={!sidebarOpen}
      >
        {sidebar}
      </aside>

      {/* Mobile drawer: always mounted so it can slide */}
      <div
        className={cn(
          "fixed inset-0 z-50 md:hidden",
          drawerOpen ? "pointer-events-auto" : "pointer-events-none",
        )}
      >
        <div
          aria-hidden
          className={cn(
            "absolute inset-0 bg-black/40 transition-opacity duration-200",
            drawerOpen ? "opacity-100" : "opacity-0",
          )}
          onClick={() => setDrawerOpen(false)}
        />
        <aside
          className={cn(
            "absolute inset-y-0 left-0 border-r border-border shadow-lg transition-transform duration-200",
            drawerOpen ? "translate-x-0" : "-translate-x-full",
          )}
          inert={!drawerOpen}
        >
          {sidebar}
        </aside>
      </div>

      {/* Main pane */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-13 shrink-0 items-center justify-between px-3 sm:px-4">
          <div className="flex items-center gap-1.5">
            {/* Mobile: open drawer */}
            <Button
              aria-label="Open menu"
              className="md:hidden"
              onClick={() => setDrawerOpen(true)}
              size="icon-sm"
              type="button"
              variant="ghost"
            >
              <MenuIcon className="size-4" />
            </Button>

            {/* Desktop: reopen sidebar + new chat when it's collapsed */}
            {!sidebarOpen && (
              <div className="hidden items-center gap-1 md:flex">
                <Button
                  aria-label="Open sidebar"
                  onClick={toggleSidebar}
                  size="icon-sm"
                  type="button"
                  variant="ghost"
                >
                  <PanelLeftIcon className="size-4" />
                </Button>
                <Button
                  aria-label="New chat"
                  onClick={handleNewChat}
                  size="icon-sm"
                  type="button"
                  variant="ghost"
                >
                  <SquarePenIcon className="size-4" />
                </Button>
              </div>
            )}

            <h1 className="ml-1 text-sm font-semibold tracking-tight">
              AI Personal Assistant
            </h1>
          </div>

          <div className="flex items-center gap-1">
            <Button
              aria-label="New chat"
              className="md:hidden"
              onClick={handleNewChat}
              size="icon-sm"
              type="button"
              variant="ghost"
            >
              <SquarePenIcon className="size-4" />
            </Button>
            <Button
              aria-label={
                isDark ? "Switch to light mode" : "Switch to dark mode"
              }
              onClick={toggleTheme}
              size="icon-sm"
              type="button"
              variant="ghost"
            >
              {isDark ? (
                <SunIcon className="size-4" />
              ) : (
                <MoonIcon className="size-4" />
              )}
            </Button>
          </div>
        </header>

        <main className="relative flex min-h-0 flex-1 flex-col">
          <Conversation className="min-h-0 flex-1">
            <ConversationContent className="mx-auto w-full max-w-3xl flex-1 px-4 py-6">
              {isHistoryLoading ? (
                <div className="flex flex-1 items-center justify-center gap-2 py-20 text-sm text-muted-foreground">
                  <Spinner className="size-4" />
                  <span>Loading conversation...</span>
                </div>
              ) : messages.length === 0 ? (
                <WelcomeState />
              ) : (
                <>
                  {messages.map((message, index) => {
                    const isLast = index === messages.length - 1;
                    const streaming =
                      message.role === "assistant" &&
                      isLast &&
                      status === "streaming";
                    const hasText = Boolean(getMessageText(message));

                    return (
                      <Message from={message.role} key={message.id}>
                        <MessageContent>
                          {message.parts.map((part, i) => {
                            const key = `${message.id}-${part.type}-${i}`;

                            if (part.type === "reasoning") {
                              return (
                                <Reasoning isStreaming={streaming} key={key}>
                                  <ReasoningTrigger />
                                  <ReasoningContent>
                                    {part.text}
                                  </ReasoningContent>
                                </Reasoning>
                              );
                            }

                            if (part.type === "text") {
                              if (message.role === "user") {
                                return editingId === message.id ? (
                                  <UserMessageEditor
                                    initialText={part.text}
                                    key={key}
                                    onCancel={() => setEditingId(null)}
                                    onSave={(text) =>
                                      handleSaveEdit(message.id, text)
                                    }
                                  />
                                ) : (
                                  <div
                                    className="break-words whitespace-pre-wrap"
                                    key={key}
                                  >
                                    {part.text}
                                  </div>
                                );
                              }

                              return (
                                <MessageResponse
                                  isAnimating={streaming}
                                  key={key}
                                >
                                  {part.text}
                                </MessageResponse>
                              );
                            }

                            return null;
                          })}
                        </MessageContent>

                        {message.role === "assistant" &&
                          !streaming &&
                          hasText && (
                            <MessageActions>
                              <MessageAction
                                label="Copy response"
                                onClick={() => void handleCopy(message)}
                                tooltip={
                                  copiedId === message.id ? "Copied" : "Copy"
                                }
                              >
                                {copiedId === message.id ? (
                                  <CheckIcon className="size-3.5" />
                                ) : (
                                  <CopyIcon className="size-3.5" />
                                )}
                              </MessageAction>
                              {isLast && (
                                <MessageAction
                                  label="Regenerate response"
                                  onClick={() =>
                                    void regenerate({
                                      body: { model: selectedModel },
                                    })
                                  }
                                  tooltip="Retry"
                                >
                                  <RefreshCcwIcon className="size-3.5" />
                                </MessageAction>
                              )}
                            </MessageActions>
                          )}

                        {message.role === "user" &&
                          hasText &&
                          editingId !== message.id && (
                            <MessageActions
                              className={cn(
                                "justify-end opacity-0 transition-opacity",
                                "group-hover:opacity-100 focus-within:opacity-100 max-md:opacity-100",
                              )}
                            >
                              <MessageAction
                                label="Copy message"
                                onClick={() => void handleCopy(message)}
                                tooltip={
                                  copiedId === message.id ? "Copied" : "Copy"
                                }
                              >
                                {copiedId === message.id ? (
                                  <CheckIcon className="size-3.5" />
                                ) : (
                                  <CopyIcon className="size-3.5" />
                                )}
                              </MessageAction>
                              <MessageAction
                                disabled={isGenerating}
                                label="Edit message"
                                onClick={() => setEditingId(message.id)}
                                tooltip="Edit"
                              >
                                <PencilIcon className="size-3.5" />
                              </MessageAction>
                              <MessageAction
                                disabled={isGenerating}
                                label="Resend message"
                                onClick={() => handleResend(message.id)}
                                tooltip="Resend"
                              >
                                <RefreshCwIcon className="size-3.5" />
                              </MessageAction>
                            </MessageActions>
                          )}
                      </Message>
                    );
                  })}

                  {showThinking && (
                    <Message from="assistant">
                      <MessageContent>
                        <div className="flex items-center gap-2 text-sm text-muted-foreground">
                          <Spinner className="size-4" />
                          <Shimmer duration={1.5}>
                            Generating response...
                          </Shimmer>
                        </div>
                      </MessageContent>
                    </Message>
                  )}
                </>
              )}
            </ConversationContent>

            {messages.length > 0 && (
              <ConversationDownload
                filename={`chat-${id}.md`}
                messages={messages}
              />
            )}
            <ConversationScrollButton />
          </Conversation>

          {(error || historyError) && (
            <div className="mx-auto w-full max-w-3xl px-4 pb-2">
              <Alert variant="destructive">
                <AlertTitle>Something went wrong</AlertTitle>
                <AlertDescription className="flex items-center justify-between gap-2">
                  <span>{error?.message || historyError}</span>
                  {error && (
                    <Button
                      onClick={() => clearError()}
                      size="xs"
                      type="button"
                      variant="outline"
                    >
                      Dismiss
                    </Button>
                  )}
                </AlertDescription>
              </Alert>
            </div>
          )}

          {/* Composer */}
          <div className="shrink-0 bg-background px-4 pt-2 pb-4">
            <div className="mx-auto w-full max-w-3xl">
              <PromptInput onSubmit={handleSubmit}>
                <PromptInputBody>
                  <PromptInputTextarea
                    aria-label="Message input"
                    onChange={(e) => setInput(e.currentTarget.value)}
                    placeholder="Ask anything..."
                    value={input}
                  />
                </PromptInputBody>
                <PromptInputFooter>
                  <PromptInputTools>
                    <PromptInputSelect
                      onValueChange={(v) => {
                        if (typeof v === "string") setSelectedModel(v);
                      }}
                      value={selectedModel}
                    >
                      <PromptInputSelectTrigger aria-label="Select model">
                        <PromptInputSelectValue>
                          {MODELS.find((m) => m.id === selectedModel)?.name ??
                            selectedModel}
                        </PromptInputSelectValue>
                      </PromptInputSelectTrigger>
                      <PromptInputSelectContent>
                        {MODELS.map((m) => (
                          <PromptInputSelectItem key={m.id} value={m.id}>
                            {m.name}
                          </PromptInputSelectItem>
                        ))}
                      </PromptInputSelectContent>
                    </PromptInputSelect>
                  </PromptInputTools>

                  <PromptInputSubmit
                    disabled={!input.trim() && !isGenerating}
                    onStop={stop}
                    status={status}
                  />
                </PromptInputFooter>
              </PromptInput>
            </div>
          </div>
        </main>
      </div>

      {/* Delete confirmation */}
      <AlertDialog
        onOpenChange={(open) => {
          if (!open && !isDeleting) setPendingDelete(null);
        }}
        open={Boolean(pendingDelete)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete chat?</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingDelete?.title
                ? `"${pendingDelete.title}" will be permanently deleted.`
                : "This chat will be permanently deleted."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={isDeleting}
              onClick={() => void handleConfirmDelete()}
              variant="destructive"
            >
              {isDeleting ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Toaster theme={isDark ? "dark" : "light"} />
    </div>
  );
}
