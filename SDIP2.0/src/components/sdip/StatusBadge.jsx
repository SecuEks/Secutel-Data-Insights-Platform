import React from "react";
import { STATUS_BADGE_STYLES } from "@/lib/permissions";
import { cn } from "@/lib/utils";

export default function StatusBadge({ status, label }) {
  const style = STATUS_BADGE_STYLES[status] || "bg-slate-100 text-slate-600 dark:bg-slate-500/20 dark:text-slate-300";
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium capitalize", style)}>
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
      {label || status}
    </span>
  );
}