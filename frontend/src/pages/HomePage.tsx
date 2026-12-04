import React, { useEffect, useRef, useState } from "react";
import { MessageSquare, Mic, Send, Zap } from "lucide-react";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { StatusPill } from "../components/StatusPill";
import { VoiceOrb } from "../components/VoiceOrb";
import { useApp } from "../state/AppContext";

const QUICK_ACTIONS = [
  { label: "Add udhaar", prompt: "Sharma ji ko 5 kilo cheeni udhaar likh do... nahi, 7 kilo." },
  { label: "Check balance", prompt: "Rajesh Sharma ka balance kitna hai?" },
  { label: "Today's summary", prompt: "Aaj ka hisaab summarize kar do." },
];

export const HomePage: React.FC = () => {
  const {
    orbState,
    micActive,
    micLevel,
    transcript,
    lastLatencyMs,
    avgLatencyMs,
    toggleMic,
    sendTextTurn,
  } = useApp();

  const [mode, setMode] = useState<"voice" | "chat">("voice");
  const [textInput, setTextInput] = useState("");
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [transcript]);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!textInput.trim()) return;
    sendTextTurn(textInput);
    setTextInput("");
  };

  return (
    <div className="space-y-6">
      {/* Top Row: Title, Mode Toggle, Latency Pill */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Assistant</h1>
          <p className="text-sm text-ink-secondary">
            Speak in Hindi, Hinglish, Tamil, or Tanglish.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {lastLatencyMs !== null && (
            <StatusPill tone="neutral" className="tabular-nums">
              <Zap size={12} className="text-accent" />
              {lastLatencyMs} ms {avgLatencyMs ? `(avg ${avgLatencyMs} ms)` : ""}
            </StatusPill>
          )}

          <div
            role="tablist"
            aria-label="Interaction mode"
            className="inline-flex rounded-2xl bg-black/5 dark:bg-white/10 p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "voice"}
              onClick={() => setMode("voice")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-medium transition-all ${
                mode === "voice"
                  ? "bg-surface text-ink shadow-sm"
                  : "text-ink-secondary hover:text-ink"
              }`}
            >
              <Mic size={14} />
              Voice
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "chat"}
              onClick={() => setMode("chat")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-medium transition-all ${
                mode === "chat"
                  ? "bg-surface text-ink shadow-sm"
                  : "text-ink-secondary hover:text-ink"
              }`}
            >
              <MessageSquare size={14} />
              Chat
            </button>
          </div>
        </div>
      </div>

      {/* Main Voice Orb / Chat Area */}
      <Card className="p-5 sm:p-6 flex flex-col gap-4">
        {mode === "voice" && (
          <div className="py-2 flex flex-col items-center justify-center border-b border-hairline">
            <VoiceOrb
              state={orbState}
              micActive={micActive}
              micLevel={micLevel}
              size="md"
              onClick={toggleMic}
            />
          </div>
        )}

        {/* Quick-Action Chips */}
        <div className="flex flex-wrap items-center gap-2">
          {QUICK_ACTIONS.map((qa) => (
            <button
              key={qa.label}
              type="button"
              onClick={() => sendTextTurn(qa.prompt)}
              className="rounded-full border border-hairline bg-canvas px-3.5 py-1.5 text-xs font-medium text-ink-secondary hover:text-ink hover:border-accent/40 transition-colors"
            >
              {qa.label}
            </button>
          ))}
        </div>

        {/* iMessage-Style Live Transcript & Chat */}
        <div className="h-48 sm:h-56 overflow-y-auto rounded-2xl bg-canvas/60 border border-hairline p-4 space-y-3">
          {transcript.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-4">
              <p className="text-sm font-medium text-ink">Ready for your first entry</p>
              <p className="text-xs text-ink-secondary mt-1 max-w-sm">
                Tap the orb to speak, or tap a quick-action chip above to try a sample request.
              </p>
            </div>
          ) : (
            transcript.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${m.speaker === "user" ? "items-end" : "items-start"}`}
              >
                <div
                  className={`max-w-[82%] rounded-3xl px-4 py-2.5 text-sm leading-relaxed ${
                    m.speaker === "user"
                      ? "bg-accent text-white rounded-br-md"
                      : "bg-surface border border-hairline text-ink rounded-bl-md shadow-sm"
                  }`}
                >
                  {m.text}
                </div>
                <span className="text-[10px] text-ink-secondary mt-1 px-1">{m.timestamp}</span>
              </div>
            ))
          )}
          <div ref={endRef} />
        </div>

        {/* Chat Input */}
        <form onSubmit={handleSend} className="flex gap-2.5">
          <input
            type="text"
            value={textInput}
            onChange={(e) => setTextInput(e.target.value)}
            placeholder="Message Bol-Khata in Hindi, Hinglish, or Tamil..."
            aria-label="Message Bol-Khata"
            className="flex-1 rounded-2xl border border-hairline bg-canvas px-4 py-3 text-sm text-ink placeholder:text-ink-secondary/60 focus:outline-none focus:ring-2 focus:ring-accent"
          />
          <Button type="submit" variant="primary" size="md" aria-label="Send message">
            <Send size={16} />
          </Button>
        </form>
      </Card>
    </div>
  );
};
