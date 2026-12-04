import React, { useState } from "react";
import { Check, ShieldAlert, X } from "lucide-react";
import { api } from "../api/client";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { Skeleton } from "../components/Skeleton";
import { StatusPill } from "../components/StatusPill";
import { useApp } from "../state/AppContext";

export const ApprovalsPage: React.FC = () => {
  const { dashboard, refreshState } = useApp();
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const approvals = dashboard?.approvals || [];
  const pending = approvals.filter((a) => a.status === "pending");
  const resolved = approvals.filter((a) => a.status !== "pending");

  const handleResolve = async (id: number, decision: "approved" | "rejected") => {
    setBusyId(id);
    setError(null);
    try {
      await api.resolveApproval(id, decision);
      await refreshState();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Approvals</h1>
        <p className="text-sm text-ink-secondary">
          Human-in-the-loop queue for credit limits and purchase orders above ₹10,000.
        </p>
      </div>

      {error && (
        <div className="rounded-2xl bg-red-500/10 border border-red-500/20 px-4 py-3 text-xs text-red-600 dark:text-red-400">
          {error}
        </div>
      )}

      {!dashboard ? (
        <Card className="p-6 space-y-3">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </Card>
      ) : pending.length === 0 ? (
        <Card className="p-12 text-center space-y-2">
          <ShieldAlert size={28} className="mx-auto text-ink-secondary opacity-60" />
          <p className="text-sm font-medium">All caught up</p>
          <p className="text-xs text-ink-secondary">
            Over-limit credit requests and high-value purchase orders will appear here.
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {pending.map((a) => {
            const d = a.details_parsed || {};
            const title =
              a.kind === "credit_limit_exceeded"
                ? `Credit limit exceeded — ${d.customer_name || "Customer"}`
                : a.kind === "high_value_po"
                ? `High-value Purchase Order — ${d.item}`
                : a.kind;
            const desc =
              a.kind === "credit_limit_exceeded"
                ? `Requested +₹${d.amount} (${d.qty} ${d.item}). Current balance ₹${d.current_balance} / limit ₹${d.credit_limit}.`
                : a.kind === "high_value_po"
                ? `PO #${d.po_id}: ${d.qty} ${d.unit || ""} ${d.item} totaling ₹${d.total_amount}.`
                : JSON.stringify(d);

            return (
              <Card key={a.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <StatusPill tone="warning">Pending #{a.id}</StatusPill>
                    <span className="text-xs text-ink-secondary">
                      {new Date(a.created_at).toLocaleTimeString()}
                    </span>
                  </div>
                  <p className="text-sm font-semibold">{title}</p>
                  <p className="text-xs text-ink-secondary">{desc}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    variant="success"
                    size="sm"
                    disabled={busyId === a.id}
                    onClick={() => handleResolve(a.id, "approved")}
                  >
                    <Check size={15} />
                    Approve
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    disabled={busyId === a.id}
                    onClick={() => handleResolve(a.id, "rejected")}
                  >
                    <X size={15} />
                    Reject
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {resolved.length > 0 && (
        <div className="space-y-3 pt-4">
          <h2 className="text-sm font-semibold text-ink-secondary">Recently resolved</h2>
          <Card className="divide-y divide-hairline">
            {resolved.slice(0, 8).map((a) => (
              <div key={a.id} className="flex items-center justify-between px-5 py-3.5 text-xs">
                <span className="font-medium text-ink">
                  #{a.id} • {a.kind}
                </span>
                <StatusPill tone={a.status === "approved" ? "success" : "danger"}>
                  {a.status}
                </StatusPill>
              </div>
            ))}
          </Card>
        </div>
      )}
    </div>
  );
};
