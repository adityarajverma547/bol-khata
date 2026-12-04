import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, Copy, Mic, Play, ShieldCheck } from "lucide-react";
import { NavBar } from "../components/NavBar";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { StatusPill } from "../components/StatusPill";
import { useApp } from "../state/AppContext";

const SCENARIOS = [
  {
    title: "1. Disambiguation + Mid-Sentence Correction",
    phrase: "Sharma ji ko 5 kilo cheeni udhaar likh do... nahi, 7 kilo.",
    expect:
      "Asks Rajesh Sharma vs Vikram Sharma, reads back 7 kg cheeni (₹315), waits for 'haan', commits & updates stock.",
  },
  {
    title: "2. Tamil / Tanglish Language Switch",
    phrase: "Murugan Stores ku 3 packet Maggi udhaar ezhuthunga.",
    expect:
      "Agent switches seamlessly to Tamil/Tanglish, reads back ₹42, commits after 'aama' or 'yes'.",
  },
  {
    title: "3. Over-Credit-Limit → Human-in-the-Loop",
    phrase: "Vikram Sharma ko 10 litre tel udhaar likh do.",
    expect:
      "Exceeds ₹3,000 limit and routes to Approvals. Click Approve/Reject and hear the voice announcement.",
  },
  {
    title: "4. Duplicate Detection (5-min window)",
    phrase: "Rajesh Sharma ko 7 kilo cheeni udhaar likh do.",
    expect:
      "Flags duplicate warning for identical entry within 5 minutes and asks for confirmation.",
  },
  {
    title: "5. Undo (Reversing Entry)",
    phrase: "Undo that.",
    expect: "Posts an append-only reversing entry (never deletes), restoring balance & stock.",
  },
  {
    title: "6. Unclear / Noisy Utterance",
    phrase: "...ummm... wo cheez likh do...",
    expect: "Asks one short clarifying question instead of guessing.",
  },
];

export const DemoGuidePage: React.FC = () => {
  const navigate = useNavigate();
  const { startDemoSession } = useApp();
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);

  const handleCopy = (phrase: string, idx: number) => {
    navigator.clipboard.writeText(phrase);
    setCopiedIdx(idx);
    setTimeout(() => setCopiedIdx(null), 1500);
  };

  const handleStartDemo = async () => {
    setLoading(true);
    try {
      await startDemoSession();
      navigate("/app?demo=1");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <NavBar />

      <main className="mx-auto max-w-4xl px-4 sm:px-6 py-12 space-y-10">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-2">
            <StatusPill tone="accent">Sandbox Ready • No Sign-Up Needed</StatusPill>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight">How to run the demo</h1>
            <p className="text-sm text-ink-secondary max-w-xl">
              Follow these three steps to test every voice, safety, and human-in-the-loop rule in
              the preloaded kirana sandbox.
            </p>
          </div>
          <Button variant="primary" size="lg" onClick={handleStartDemo} disabled={loading}>
            <Play size={17} />
            {loading ? "Starting sandbox..." : "Start demo"}
          </Button>
        </div>

        {/* 3 Steps */}
        <div className="grid gap-4 sm:grid-cols-3">
          <Card className="p-5 space-y-1.5">
            <Mic size={20} className="text-accent" />
            <h2 className="text-sm font-semibold">1. Allow microphone</h2>
            <p className="text-xs text-ink-secondary">
              Grant mic access when Chrome or Edge prompts so Gemini Live can hear you.
            </p>
          </Card>
          <Card className="p-5 space-y-1.5">
            <Play size={20} className="text-accent" />
            <h2 className="text-sm font-semibold">2. Tap the voice orb</h2>
            <p className="text-xs text-ink-secondary">
              Tap the pulsing orb on the Assistant tab (or switch to Chat to type).
            </p>
          </Card>
          <Card className="p-5 space-y-1.5">
            <ShieldCheck size={20} className="text-accent" />
            <h2 className="text-sm font-semibold">3. Say the example phrases</h2>
            <p className="text-xs text-ink-secondary">
              Confirm read-backs with &ldquo;haan&rdquo; or &ldquo;yes&rdquo; and watch the floating checklist tick off.
            </p>
          </Card>
        </div>

        {/* Copyable Scenario Cards */}
        <div className="space-y-3">
          <h2 className="text-lg font-semibold">6 Demo Scenarios</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {SCENARIOS.map((sc, idx) => (
              <Card key={sc.title} className="p-5 flex flex-col justify-between gap-3">
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold">{sc.title}</h3>
                  <div className="rounded-2xl bg-canvas border border-hairline px-3.5 py-2.5 text-xs font-medium text-ink">
                    &ldquo;{sc.phrase}&rdquo;
                  </div>
                  <p className="text-xs text-ink-secondary">{sc.expect}</p>
                </div>
                <div className="flex justify-end">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => handleCopy(sc.phrase, idx)}
                  >
                    {copiedIdx === idx ? <Check size={14} /> : <Copy size={14} />}
                    {copiedIdx === idx ? "Copied" : "Copy phrase"}
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
};
