import React from "react";
import { RotateCcw } from "lucide-react";
import type { LedgerEntry } from "../types";
import { StatusPill } from "./StatusPill";

interface LedgerRowProps {
  entry: LedgerEntry;
  onUndo?: (txnId: number) => void;
  undoLoading?: boolean;
}

export const LedgerRow: React.FC<LedgerRowProps> = ({ entry, onUndo, undoLoading }) => {
  const isCredit = entry.entry_type === "credit";
  const isReversal = entry.entry_type === "reversal";
  const dateStr = entry.created_at
    ? new Date(entry.created_at).toLocaleString([], {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";

  const canUndo =
    onUndo && !isReversal && !entry.is_reversed && entry.entry_type === "credit";

  return (
    <div className="flex items-center justify-between gap-4 py-3.5 border-b border-hairline last:border-b-0">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-sm text-ink truncate">{entry.item}</span>
          <StatusPill tone="neutral" className="px-2 py-0.5 text-[11px]">
            {entry.source}
          </StatusPill>
          {isReversal && (
            <StatusPill tone="warning" className="px-2 py-0.5 text-[11px]">
              Reversal #{entry.reversed_txn_id}
            </StatusPill>
          )}
          {entry.is_reversed && (
            <StatusPill tone="neutral" className="px-2 py-0.5 text-[11px]">
              Reversed
            </StatusPill>
          )}
        </div>
        <p className="text-xs text-ink-secondary mt-0.5">
          {dateStr} • Qty {Math.abs(entry.qty)} • {entry.entry_type}
        </p>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <span
          className={`text-sm font-semibold tabular-nums ${
            isCredit
              ? "text-red-600 dark:text-red-400"
              : "text-emerald-600 dark:text-emerald-400"
          }`}
        >
          {entry.amount > 0 ? `+₹${entry.amount.toFixed(0)}` : `-₹${Math.abs(entry.amount).toFixed(0)}`}
        </span>

        {canUndo && (
          <button
            type="button"
            disabled={undoLoading}
            onClick={() => onUndo(entry.id)}
            aria-label={`Undo transaction ${entry.id}`}
            className="inline-flex items-center gap-1 rounded-xl border border-hairline px-2.5 py-1.5 text-xs font-medium text-ink-secondary hover:text-ink hover:bg-black/5 dark:hover:bg-white/10 transition-colors disabled:opacity-50"
          >
            <RotateCcw size={13} />
            Undo
          </button>
        )}
      </div>
    </div>
  );
};
