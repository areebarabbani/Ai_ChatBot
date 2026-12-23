"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  ScanText,
  XCircle,
} from "lucide-react";
import type { RagDocumentStatus } from "@/lib/rag/local-rag-client";
import { cn } from "@/lib/utils";

const STATUS_CONFIG: Record<
  RagDocumentStatus,
  {
    label: string;
    className: string;
    icon: typeof CheckCircle2;
    spin?: boolean;
  }
> = {
  ready: {
    label: "Indexed",
    className:
      "bg-emerald-50 text-emerald-700 ring-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-400/25",
    icon: CheckCircle2,
  },
  processing: {
    label: "Processing",
    className:
      "bg-sky-50 text-sky-700 ring-sky-500/20 dark:bg-sky-500/10 dark:text-sky-300 dark:ring-sky-400/25",
    icon: Loader2,
    spin: true,
  },
  pending: {
    label: "Pending",
    className:
      "bg-zinc-100 text-zinc-600 ring-zinc-300/60 dark:bg-white/[0.06] dark:text-zinc-300 dark:ring-white/10",
    icon: Clock,
  },
  needs_ocr: {
    label: "Needs OCR",
    className:
      "bg-amber-50 text-amber-700 ring-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-400/25",
    icon: ScanText,
  },
  failed: {
    label: "Failed",
    className:
      "bg-rose-50 text-rose-700 ring-rose-500/20 dark:bg-rose-500/10 dark:text-rose-300 dark:ring-rose-400/25",
    icon: XCircle,
  },
};

export function DocumentStatusBadge({
  status,
  hasWarning = false,
  className,
}: {
  status: RagDocumentStatus;
  hasWarning?: boolean;
  className?: string;
}) {
  const cfg = STATUS_CONFIG[status] ?? STATUS_CONFIG.pending;
  const Icon = hasWarning && status === "ready" ? AlertTriangle : cfg.icon;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1",
        hasWarning && status === "ready"
          ? "bg-amber-50 text-amber-700 ring-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-400/25"
          : cfg.className,
        className
      )}
    >
      <Icon
        aria-hidden="true"
        className={cn("size-3", cfg.spin && "animate-spin")}
      />
      <span>{hasWarning && status === "ready" ? "Indexed (partial)" : cfg.label}</span>
    </span>
  );
}
