import React from "react";
import { Activity, Clock, UserCheck } from "lucide-react";
import { Card } from "../components/Card";
import { Skeleton } from "../components/Skeleton";
import { StatusPill } from "../components/StatusPill";
import { useApp } from "../state/AppContext";

export const ActivityPage: React.FC = () => {
  const { dashboard, lastLatencyMs, avgLatencyMs } = useApp();
  const actions = dashboard?.actions || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Activity</h1>
          <p className="text-sm text-ink-secondary">
            Every Gemini Live tool call, deterministic rule check, latency, and human intervention.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <StatusPill tone="success">
            Automated: {dashboard?.counters?.automated ?? 0}
          </StatusPill>
          <StatusPill tone="warning">
            Needs Human: {dashboard?.counters?.needing_human ?? 0}
          </StatusPill>
          {lastLatencyMs !== null && (
            <StatusPill tone="neutral">
              Voice latency: {lastLatencyMs} ms {avgLatencyMs ? `(avg ${avgLatencyMs} ms)` : ""}
            </StatusPill>
          )}
        </div>
      </div>

      {!dashboard ? (
        <Card className="p-6 space-y-3">
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </Card>
      ) : actions.length === 0 ? (
        <Card className="p-12 text-center space-y-2">
          <Activity size={28} className="mx-auto text-ink-secondary opacity-60" />
          <p className="text-sm font-medium">No tool calls recorded yet</p>
          <p className="text-xs text-ink-secondary">
            Start speaking on the Home tab to see live agent execution traces here.
          </p>
        </Card>
      ) : (
        <Card className="divide-y divide-hairline">
          {actions.map((act) => {
            const tone =
              act.status === "done"
                ? "success"
                : act.status === "waiting for human"
                ? "warning"
                : "danger";
            return (
              <div key={act.id} className="p-5 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-accent">
                      {act.tool_name}
                    </span>
                    <StatusPill tone={tone}>{act.status}</StatusPill>
                    {act.human_intervention && (
                      <StatusPill tone="warning">
                        <UserCheck size={12} />
                        Human intervention
                      </StatusPill>
                    )}
                  </div>
                  <div className="flex items-center gap-3 text-xs text-ink-secondary tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <Clock size={12} />
                      {act.latency_ms} ms
                    </span>
                    <span>{new Date(act.created_at).toLocaleTimeString()}</span>
                  </div>
                </div>
                <p className="text-sm text-ink">{act.summary}</p>
              </div>
            );
          })}
        </Card>
      )}
    </div>
  );
};
