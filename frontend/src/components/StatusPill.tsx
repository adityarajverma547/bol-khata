import React from "react";

interface StatusPillProps {
  tone?: "success" | "warning" | "danger" | "neutral" | "accent";
  children: React.ReactNode;
  className?: string;
}

export const StatusPill: React.FC<StatusPillProps> = ({
  tone = "neutral",
  children,
  className = "",
}) => {
  const tones: Record<string, string> = {
    success: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    warning: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
    danger: "bg-red-500/15 text-red-700 dark:text-red-300",
    accent: "bg-accent/15 text-accent",
    neutral: "bg-black/5 dark:bg-white/10 text-ink-secondary",
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${tones[tone]} ${className}`}
    >
      {children}
    </span>
  );
};
