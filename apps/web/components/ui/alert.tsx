import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

type Tone = "error" | "success" | "info";

const tones: Record<Tone, string> = {
  error: "bg-danger-soft text-danger border-danger/20",
  success: "bg-success-soft text-success border-success/20",
  info: "bg-surface-muted text-ink-muted border-line",
};

export function Alert({
  tone = "info",
  children,
  className,
}: {
  tone?: Tone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn("rounded-md border px-3.5 py-3 text-sm", tones[tone], className)}
    >
      {children}
    </div>
  );
}
