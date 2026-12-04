import React from "react";

export const Skeleton: React.FC<{ className?: string }> = ({ className = "h-6 w-full" }) => (
  <div className={`animate-pulse rounded-2xl bg-black/5 dark:bg-white/10 ${className}`} />
);
