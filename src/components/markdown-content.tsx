"use client";

import { Check, Copy } from "lucide-react";
import Link from "next/link";
import { isValidElement, type ReactNode, useState } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import remarkGfm from "remark-gfm";
import { cn } from "@/lib/utils";

function extractText(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(extractText).join("");
  }
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return extractText(node.props.children);
  }
  return "";
}

function CodeBlock({
  language,
  rawCode,
  children,
}: {
  language: string;
  rawCode: string;
  children: ReactNode;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(rawCode.replace(/\n$/, ""));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="my-3.5 overflow-hidden rounded-xl bg-zinc-950 text-zinc-100 ring-1 ring-black/10 dark:bg-zinc-900/90 dark:ring-white/10">
      <div className="flex items-center justify-between border-b border-white/10 bg-white/[0.02] px-3.5 py-1.5 text-[11px] text-zinc-400">
        <span className="font-mono uppercase tracking-wider">
          {language || "code"}
        </span>
        <button
          className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-zinc-300 transition-colors hover:bg-white/10 hover:text-white"
          onClick={handleCopy}
          type="button"
        >
          {copied ? (
            <>
              <Check className="size-3 text-emerald-400" />
              Copied
            </>
          ) : (
            <>
              <Copy className="size-3" />
              Copy
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-3.5 font-mono text-[12.5px] leading-relaxed">
        {children}
      </pre>
    </div>
  );
}

const markdownComponents: Components = {
  h1: ({ children }) => (
    <h1 className="mt-5 mb-2.5 text-[1.45em] font-semibold leading-snug tracking-tight text-zinc-900 first:mt-0 dark:text-zinc-50">
      {children}
    </h1>
  ),
  h2: ({ children }) => (
    <h2 className="mt-4.5 mb-2 text-[1.25em] font-semibold leading-snug tracking-tight text-zinc-900 first:mt-0 dark:text-zinc-50">
      {children}
    </h2>
  ),
  h3: ({ children }) => (
    <h3 className="mt-4 mb-1.5 text-[1.1em] font-semibold leading-snug text-zinc-900 first:mt-0 dark:text-zinc-100">
      {children}
    </h3>
  ),
  h4: ({ children }) => (
    <h4 className="mt-3.5 mb-1 text-[1em] font-semibold leading-snug text-zinc-900 first:mt-0 dark:text-zinc-100">
      {children}
    </h4>
  ),
  h5: ({ children }) => (
    <h5 className="mt-3 mb-1 text-[0.95em] font-semibold text-zinc-800 first:mt-0 dark:text-zinc-200">
      {children}
    </h5>
  ),
  h6: ({ children }) => (
    <h6 className="mt-3 mb-1 text-[0.9em] font-semibold uppercase tracking-wide text-zinc-500 first:mt-0 dark:text-zinc-400">
      {children}
    </h6>
  ),
  p: ({ children }) => (
    <p className="my-2.5 text-pretty first:mt-0 last:mb-0">{children}</p>
  ),
  strong: ({ children }) => (
    <strong className="font-semibold text-zinc-900 dark:text-zinc-50">
      {children}
    </strong>
  ),
  em: ({ children }) => <em className="italic">{children}</em>,
  del: ({ children }) => (
    <del className="text-zinc-400 line-through dark:text-zinc-500">
      {children}
    </del>
  ),
  hr: () => <hr className="my-5 border-zinc-200/80 dark:border-white/10" />,
  ul: ({ children, className }) => {
    const isTaskList = className?.includes("contains-task-list");
    return (
      <ul
        className={cn(
          "my-2.5 space-y-1.5 first:mt-0 last:mb-0",
          isTaskList
            ? "list-none pl-1"
            : "list-disc pl-5 marker:text-zinc-400 dark:marker:text-zinc-500"
        )}
      >
        {children}
      </ul>
    );
  },
  ol: ({ children }) => (
    <ol className="my-2.5 list-decimal space-y-1.5 pl-5 marker:font-mono marker:text-[0.88em] marker:text-zinc-400 first:mt-0 last:mb-0 dark:marker:text-zinc-500">
      {children}
    </ol>
  ),
  li: ({ children, className }) => {
    const isTask = className?.includes("task-list-item");
    return (
      <li
        className={cn(
          "leading-relaxed [&>ol]:mt-1.5 [&>p]:my-1 [&>ul]:mt-1.5",
          isTask && "flex items-start gap-2"
        )}
      >
        {children}
      </li>
    );
  },
  input: ({ type, checked }) => {
    if (type !== "checkbox") return null;
    return (
      <input
        checked={Boolean(checked)}
        className="mt-1 size-3.5 shrink-0 rounded accent-indigo-600 dark:accent-indigo-400"
        readOnly
        type="checkbox"
      />
    );
  },
  blockquote: ({ children }) => (
    <blockquote className="my-3 rounded-r-lg border-l-2 border-indigo-500/45 bg-zinc-50/90 px-3.5 py-2 text-[0.95em] text-zinc-600 [&>p]:my-1 dark:border-indigo-400/45 dark:bg-white/[0.03] dark:text-zinc-400">
      {children}
    </blockquote>
  ),
  table: ({ children }) => (
    <div className="my-3.5 overflow-x-auto rounded-xl ring-1 ring-zinc-200/80 dark:ring-white/10">
      <table className="w-full border-collapse text-left text-[13px]">
        {children}
      </table>
    </div>
  ),
  thead: ({ children }) => (
    <thead className="border-b border-zinc-200/80 bg-zinc-50 text-zinc-800 dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-200">
      {children}
    </thead>
  ),
  tbody: ({ children }) => (
    <tbody className="divide-y divide-zinc-100 bg-white dark:divide-white/[0.06] dark:bg-transparent">
      {children}
    </tbody>
  ),
  tr: ({ children }) => (
    <tr className="transition-colors hover:bg-zinc-50/60 dark:hover:bg-white/[0.02]">
      {children}
    </tr>
  ),
  th: ({ children, style }) => (
    <th
      className="px-3.5 py-2 font-semibold whitespace-nowrap"
      style={style}
    >
      {children}
    </th>
  ),
  td: ({ children, style }) => (
    <td
      className="px-3.5 py-2 align-top text-zinc-700 dark:text-zinc-300"
      style={style}
    >
      {children}
    </td>
  ),
  a: ({ href, children }) => {
    const safeHref = href ?? "#";
    if (safeHref.startsWith("/")) {
      return (
        <Link
          className="font-medium text-indigo-600 underline decoration-indigo-500/35 underline-offset-2 transition-colors hover:text-indigo-700 hover:decoration-indigo-600 dark:text-indigo-400 dark:decoration-indigo-400/35 dark:hover:text-indigo-300"
          href={safeHref}
        >
          {children}
        </Link>
      );
    }
    return (
      <a
        className="font-medium text-indigo-600 underline decoration-indigo-500/35 underline-offset-2 transition-colors hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300"
        href={safeHref}
        rel="noopener noreferrer"
        target="_blank"
      >
        {children}
      </a>
    );
  },
  pre: ({ children }) => {
    if (isValidElement<{ className?: string; children?: ReactNode }>(children)) {
      const className = children.props.className ?? "";
      const match = className.match(/language-([\w+-]+)/);
      const language = match?.[1] ?? "";
      const rawCode = extractText(children.props.children);
      return (
        <CodeBlock language={language} rawCode={rawCode}>
          {children}
        </CodeBlock>
      );
    }
    return (
      <CodeBlock language="" rawCode={extractText(children)}>
        {children}
      </CodeBlock>
    );
  },
  code: ({ className, children, ...props }) => {
    const isBlock =
      Boolean(className && /language-|hljs/.test(className)) ||
      (typeof children === "string" && children.includes("\n"));
    if (isBlock) {
      return (
        <code className={cn("font-mono", className)} {...props}>
          {children}
        </code>
      );
    }
    return (
      <code
        className="rounded-md bg-zinc-900/[0.06] px-1.5 py-0.5 font-mono text-[0.87em] text-zinc-800 dark:bg-white/[0.09] dark:text-zinc-200"
        {...props}
      >
        {children}
      </code>
    );
  },
};

export function MarkdownContent({
  content,
  compact = false,
}: {
  content: string;
  compact?: boolean;
}) {
  return (
    <div
      className={cn(
        "min-w-0 break-words text-zinc-700 dark:text-zinc-300",
        compact ? "text-[13.5px] leading-6" : "text-[14.5px] leading-7"
      )}
    >
      <ReactMarkdown
        components={markdownComponents}
        rehypePlugins={[[rehypeHighlight, { detect: false, ignoreMissing: true }]]}
        remarkPlugins={[remarkGfm]}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
