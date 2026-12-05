"use client";

import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { CheckIcon, CopyIcon } from "lucide-react";
import type { ComponentProps, CSSProperties, HTMLAttributes } from "react";
import {
  createContext,
  memo,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  BundledLanguage,
  BundledTheme,
  HighlighterGeneric,
  ThemedToken,
} from "shiki";
import { bundledLanguages, createHighlighter } from "shiki";

/* -------------------------------------------------------------------------- */
/*  Language helpers                                                          */
/* -------------------------------------------------------------------------- */

const LANGUAGE_ALIASES: Record<string, string> = {
  cjs: "javascript",
  cts: "typescript",
  docker: "dockerfile",
  env: "dotenv",
  htm: "html",
  js: "javascript",
  jsx: "jsx",
  md: "markdown",
  mjs: "javascript",
  mts: "typescript",
  plain: "text",
  plaintext: "text",
  postgres: "sql",
  postgresql: "sql",
  py: "python",
  rb: "ruby",
  rs: "rust",
  sh: "bash",
  shell: "bash",
  shellscript: "bash",
  ts: "typescript",
  tsx: "tsx",
  txt: "text",
  yml: "yaml",
  zsh: "bash",
};

const LANGUAGE_LABELS: Record<string, string> = {
  bash: "Bash",
  c: "C",
  cpp: "C++",
  csharp: "C#",
  css: "CSS",
  diff: "Diff",
  dockerfile: "Dockerfile",
  go: "Go",
  graphql: "GraphQL",
  html: "HTML",
  java: "Java",
  javascript: "JavaScript",
  json: "JSON",
  jsonc: "JSONC",
  jsx: "JSX",
  kotlin: "Kotlin",
  markdown: "Markdown",
  php: "PHP",
  prisma: "Prisma",
  python: "Python",
  ruby: "Ruby",
  rust: "Rust",
  scss: "SCSS",
  sql: "SQL",
  swift: "Swift",
  text: "Plain Text",
  toml: "TOML",
  tsx: "TSX",
  typescript: "TypeScript",
  xml: "XML",
  yaml: "YAML",
};

export function normalizeLanguage(language?: string): string {
  const raw = (language ?? "").trim().toLowerCase();
  if (!raw) return "text";
  return LANGUAGE_ALIASES[raw] ?? raw;
}

export function formatLanguageLabel(language?: string): string {
  const normalized = normalizeLanguage(language);
  if (LANGUAGE_LABELS[normalized]) {
    return LANGUAGE_LABELS[normalized];
  }
  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

/* -------------------------------------------------------------------------- */
/*  Tokens                                                                    */
/* -------------------------------------------------------------------------- */

// Shiki uses bitflags for font styles: 1=italic, 2=bold, 4=underline
// oxlint-disable-next-line eslint(no-bitwise)
const isItalic = (fontStyle: number | undefined) => fontStyle && fontStyle & 1;
// oxlint-disable-next-line eslint(no-bitwise)
const isBold = (fontStyle: number | undefined) => fontStyle && fontStyle & 2;
const isUnderline = (fontStyle: number | undefined) =>
  // oxlint-disable-next-line eslint(no-bitwise)
  fontStyle && fontStyle & 4;

interface KeyedToken {
  token: ThemedToken;
  key: string;
}
interface KeyedLine {
  tokens: KeyedToken[];
  key: string;
}

const addKeysToTokens = (lines: ThemedToken[][]): KeyedLine[] =>
  lines.map((line, lineIdx) => ({
    key: `line-${lineIdx}`,
    tokens: line.map((token, tokenIdx) => ({
      key: `line-${lineIdx}-${tokenIdx}`,
      token,
    })),
  }));

/**
 * With `defaultColor: false`, Shiki emits `--shiki-light` / `--shiki-dark`
 * CSS variables on every token's `htmlStyle`. The classes below pick the
 * right one depending on whether the `.dark` class is active.
 */
const TokenSpan = ({ token }: { token: ThemedToken }) => (
  <span
    className="text-(--shiki-light) dark:text-(--shiki-dark)"
    style={
      {
        fontStyle: isItalic(token.fontStyle) ? "italic" : undefined,
        fontWeight: isBold(token.fontStyle) ? "bold" : undefined,
        textDecoration: isUnderline(token.fontStyle) ? "underline" : undefined,
        ...token.htmlStyle,
      } as CSSProperties
    }
  >
    {token.content}
  </span>
);

const LINE_NUMBER_CLASSES = cn(
  "block",
  "before:content-[counter(line)]",
  "before:inline-block",
  "before:[counter-increment:line]",
  "before:w-6",
  "before:mr-5",
  "before:text-right",
  "before:text-black/30 dark:before:text-white/30",
  "before:font-mono",
  "before:select-none",
);

const LineSpan = ({
  keyedLine,
  showLineNumbers,
}: {
  keyedLine: KeyedLine;
  showLineNumbers: boolean;
}) => (
  <span className={showLineNumbers ? LINE_NUMBER_CLASSES : "block"}>
    {keyedLine.tokens.length === 0
      ? "\n"
      : keyedLine.tokens.map(({ token, key }) => (
          <TokenSpan key={key} token={token} />
        ))}
  </span>
);

type CodeBlockProps = HTMLAttributes<HTMLDivElement> & {
  code: string;
  language: BundledLanguage | string;
  showLineNumbers?: boolean;
};

interface TokenizedCode {
  tokens: ThemedToken[][];
}

interface CodeBlockContextType {
  code: string;
}

const CodeBlockContext = createContext<CodeBlockContextType>({
  code: "",
});

const SHIKI_THEMES = {
  light: "github-light",
  dark: "github-dark-default",
} as const satisfies Record<string, BundledTheme>;

let sharedHighlighterPromise: Promise<
  HighlighterGeneric<BundledLanguage, BundledTheme>
> | null = null;
const loadingLanguages = new Map<string, Promise<void>>();
const tokensCache = new Map<string, TokenizedCode>();
const subscribers = new Map<string, Set<(result: TokenizedCode) => void>>();

const getTokensCacheKey = (code: string, language: string) => {
  const start = code.slice(0, 100);
  const end = code.length > 100 ? code.slice(-100) : "";
  return `${language}:${code.length}:${start}:${end}`;
};

async function getSharedHighlighter(): Promise<
  HighlighterGeneric<BundledLanguage, BundledTheme>
> {
  sharedHighlighterPromise ??= createHighlighter({
    langs: ["javascript", "typescript", "json", "bash"],
    themes: [SHIKI_THEMES.light, SHIKI_THEMES.dark],
  });
  return sharedHighlighterPromise;
}

async function ensureLanguageLoaded(
  highlighter: HighlighterGeneric<BundledLanguage, BundledTheme>,
  language: string,
): Promise<BundledLanguage | "text"> {
  const normalized = normalizeLanguage(language);
  if (normalized === "text" || !(normalized in bundledLanguages)) {
    return "text";
  }

  const loaded = highlighter.getLoadedLanguages();
  if (loaded.includes(normalized)) {
    return normalized as BundledLanguage;
  }

  let pending = loadingLanguages.get(normalized);
  if (!pending) {
    pending = highlighter
      .loadLanguage(normalized as BundledLanguage)
      .finally(() => {
        loadingLanguages.delete(normalized);
      });
    loadingLanguages.set(normalized, pending);
  }
  await pending;
  return normalized as BundledLanguage;
}

// Plain (unhighlighted) fallback shown until Shiki finishes loading.
const createRawTokens = (code: string): TokenizedCode => ({
  tokens: code.split("\n").map((line) =>
    line === ""
      ? []
      : [
          {
            content: line,
            htmlStyle: {
              "--shiki-light": "#24292f",
              "--shiki-dark": "#e6edf3",
            },
          } as unknown as ThemedToken,
        ],
  ),
});

export const highlightCode = (
  code: string,
  language: BundledLanguage | string,
  callback?: (result: TokenizedCode) => void,
): TokenizedCode | null => {
  const normalized = normalizeLanguage(language);
  const tokensCacheKey = getTokensCacheKey(code, normalized);

  const cached = tokensCache.get(tokensCacheKey);
  if (cached) {
    return cached;
  }

  if (callback) {
    if (!subscribers.has(tokensCacheKey)) {
      subscribers.set(tokensCacheKey, new Set());
    }
    subscribers.get(tokensCacheKey)?.add(callback);
  }

  getSharedHighlighter()
    .then(async (highlighter) => {
      const langToUse = await ensureLanguageLoaded(highlighter, normalized);

      const result = highlighter.codeToTokens(code, {
        lang: langToUse,
        themes: SHIKI_THEMES,
        defaultColor: false, // emit --shiki-light / --shiki-dark only
      });

      const tokenized: TokenizedCode = { tokens: result.tokens };

      tokensCache.set(tokensCacheKey, tokenized);

      const subs = subscribers.get(tokensCacheKey);
      if (subs) {
        for (const sub of subs) {
          sub(tokenized);
        }
        subscribers.delete(tokensCacheKey);
      }
    })
    .catch((error) => {
      console.error("Failed to highlight code:", error);
      subscribers.delete(tokensCacheKey);
    });

  return null;
};

/* -------------------------------------------------------------------------- */
/*  Body                                                                      */
/* -------------------------------------------------------------------------- */

const CodeBlockBody = memo(
  ({
    tokenized,
    showLineNumbers,
    className,
  }: {
    tokenized: TokenizedCode;
    showLineNumbers: boolean;
    className?: string;
  }) => {
    const keyedLines = useMemo(
      () => addKeysToTokens(tokenized.tokens),
      [tokenized.tokens],
    );

    return (
      <pre
        className={cn(
          "m-0 w-max min-w-full bg-transparent px-4 py-3.5 font-mono text-[13px] leading-[1.65]",
          className,
        )}
      >
        <code
          className={cn(
            "block font-mono",
            showLineNumbers &&
              "[counter-increment:line_0] [counter-reset:line]",
          )}
        >
          {keyedLines.map((keyedLine) => (
            <LineSpan
              key={keyedLine.key}
              keyedLine={keyedLine}
              showLineNumbers={showLineNumbers}
            />
          ))}
        </code>
      </pre>
    );
  },
  (prevProps, nextProps) =>
    prevProps.tokenized === nextProps.tokenized &&
    prevProps.showLineNumbers === nextProps.showLineNumbers &&
    prevProps.className === nextProps.className,
);

CodeBlockBody.displayName = "CodeBlockBody";

/* -------------------------------------------------------------------------- */
/*  Container / header pieces                                                 */
/* -------------------------------------------------------------------------- */

export const CodeBlockContainer = ({
  className,
  language,
  style,
  ...props
}: HTMLAttributes<HTMLDivElement> & { language: string }) => (
  <div
    className={cn(
      "group relative my-3 w-full min-w-0 max-w-full overflow-hidden rounded-xl border",
      // light
      "border-black/10 bg-[#faf9f5] text-[#24292f]",
      // dark
      "dark:border-white/10 dark:bg-[#1f1e1d] dark:text-[#e6edf3]",
      className,
    )}
    data-language={language}
    style={{
      containIntrinsicSize: "auto 200px",
      contentVisibility: "auto",
      ...style,
    }}
    {...props}
  />
);

export const CodeBlockHeader = ({
  children,
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn(
      "flex items-center justify-between px-3.5 py-1.5 text-xs",
      // light
      "border-b border-black/[0.07] bg-black/3 text-black/55",
      // dark
      "dark:border-white/[0.07] dark:bg-white/4 dark:text-white/55",
      className,
    )}
    {...props}
  >
    {children}
  </div>
);

export const CodeBlockTitle = ({
  children,
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn("flex items-center gap-2 font-medium", className)}
    {...props}
  >
    {children}
  </div>
);

export const CodeBlockFilename = ({
  children,
  className,
  ...props
}: HTMLAttributes<HTMLSpanElement>) => (
  <span className={cn("font-mono text-xs", className)} {...props}>
    {children}
  </span>
);

/** Small muted language label, shown on the left of the header. */
export const CodeBlockLanguageLabel = ({
  language,
  className,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { language?: string }) => (
  <span
    className={cn("font-mono text-xs lowercase tracking-tight", className)}
    {...props}
  >
    {normalizeLanguage(language)}
  </span>
);

export const CodeBlockActions = ({
  children,
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn("-my-1 -mr-1.5 flex items-center gap-1", className)}
    {...props}
  >
    {children}
  </div>
);

/* -------------------------------------------------------------------------- */
/*  Content                                                                   */
/* -------------------------------------------------------------------------- */

export const CodeBlockContent = ({
  code,
  language,
  showLineNumbers = false,
}: {
  code: string;
  language: BundledLanguage | string;
  showLineNumbers?: boolean;
}) => {
  const normalized = normalizeLanguage(language);
  const cacheKey = getTokensCacheKey(code, normalized);

  const rawTokens = useMemo(() => createRawTokens(code), [code]);

  // Highlighted result, tagged with the key it belongs to so a stale result
  // is never shown for different code.
  const [highlighted, setHighlighted] = useState<{
    key: string;
    tokens: TokenizedCode;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;

    const cached = highlightCode(code, language, (result) => {
      if (!cancelled) setHighlighted({ key: cacheKey, tokens: result });
    });

    // Already in the cache: highlightCode returns it and never calls the
    // callback, so apply it here.
    if (cached) setHighlighted({ key: cacheKey, tokens: cached });

    return () => {
      cancelled = true;
    };
  }, [code, language, cacheKey]);

  const tokenized =
    highlighted?.key === cacheKey
      ? highlighted.tokens
      : (tokensCache.get(cacheKey) ?? rawTokens);

  return (
    <ScrollArea
      className="w-full"
      showHorizontal
      viewportClassName="max-h-[420px] w-full"
    >
      <CodeBlockBody showLineNumbers={showLineNumbers} tokenized={tokenized} />
    </ScrollArea>
  );
};

export const CodeBlock = ({
  code,
  language,
  showLineNumbers = false,
  className,
  children,
  ...props
}: CodeBlockProps) => {
  const contextValue = useMemo(() => ({ code }), [code]);

  return (
    <CodeBlockContext.Provider value={contextValue}>
      <CodeBlockContainer className={className} language={language} {...props}>
        {children}
        <CodeBlockContent
          code={code}
          language={language}
          showLineNumbers={showLineNumbers}
        />
      </CodeBlockContainer>
    </CodeBlockContext.Provider>
  );
};

/* -------------------------------------------------------------------------- */
/*  Copy button                                                               */
/* -------------------------------------------------------------------------- */

export type CodeBlockCopyButtonProps = ComponentProps<typeof Button> & {
  onCopy?: () => void;
  onError?: (error: Error) => void;
  timeout?: number;
};

export const CodeBlockCopyButton = ({
  onCopy,
  onError,
  timeout = 2000,
  children,
  className,
  ...props
}: CodeBlockCopyButtonProps) => {
  const [isCopied, setIsCopied] = useState(false);
  const timeoutRef = useRef<number>(0);
  const { code } = useContext(CodeBlockContext);

  const copyToClipboard = useCallback(async () => {
    if (typeof window === "undefined" || !navigator?.clipboard?.writeText) {
      onError?.(new Error("Clipboard API not available"));
      return;
    }

    try {
      if (!isCopied) {
        await navigator.clipboard.writeText(code);
        setIsCopied(true);
        onCopy?.();
        timeoutRef.current = window.setTimeout(
          () => setIsCopied(false),
          timeout,
        );
      }
    } catch (error) {
      onError?.(error as Error);
    }
  }, [code, onCopy, onError, timeout, isCopied]);

  useEffect(
    () => () => {
      window.clearTimeout(timeoutRef.current);
    },
    [],
  );

  const Icon = isCopied ? CheckIcon : CopyIcon;

  return (
    <Button
      aria-label={isCopied ? "Copied code" : "Copy code"}
      className={cn(
        "h-7 gap-1.5 rounded-md px-2 text-xs font-normal",
        "text-black/55 hover:bg-black/6 hover:text-black",
        "dark:text-white/55 dark:hover:bg-white/10 dark:hover:text-white",
        className,
      )}
      onClick={copyToClipboard}
      size="sm"
      type="button"
      variant="ghost"
      {...props}
    >
      {children ?? (
        <>
          <Icon className="size-3.5" />
          <span>{isCopied ? "Copied" : "Copy"}</span>
        </>
      )}
    </Button>
  );
};

/* -------------------------------------------------------------------------- */
/*  Language selector                                                         */
/* -------------------------------------------------------------------------- */

export type CodeBlockLanguageSelectorProps = ComponentProps<typeof Select>;

export const CodeBlockLanguageSelector = (
  props: CodeBlockLanguageSelectorProps,
) => <Select {...props} />;

export type CodeBlockLanguageSelectorTriggerProps = ComponentProps<
  typeof SelectTrigger
>;

export const CodeBlockLanguageSelectorTrigger = ({
  className,
  ...props
}: CodeBlockLanguageSelectorTriggerProps) => (
  <SelectTrigger
    className={cn(
      "h-7 border-none bg-transparent px-2 text-xs text-black/55 shadow-none dark:bg-transparent dark:text-white/55",
      className,
    )}
    size="sm"
    {...props}
  />
);

export type CodeBlockLanguageSelectorValueProps = ComponentProps<
  typeof SelectValue
>;

export const CodeBlockLanguageSelectorValue = (
  props: CodeBlockLanguageSelectorValueProps,
) => <SelectValue {...props} />;

export type CodeBlockLanguageSelectorContentProps = ComponentProps<
  typeof SelectContent
>;

export const CodeBlockLanguageSelectorContent = ({
  align = "end",
  ...props
}: CodeBlockLanguageSelectorContentProps) => (
  <SelectContent align={align} {...props} />
);

export type CodeBlockLanguageSelectorItemProps = ComponentProps<
  typeof SelectItem
>;

export const CodeBlockLanguageSelectorItem = (
  props: CodeBlockLanguageSelectorItemProps,
) => <SelectItem {...props} />;
