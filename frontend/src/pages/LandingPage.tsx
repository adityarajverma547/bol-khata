import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Languages,
  Play,
  Send,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { NavBar } from "../components/NavBar";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { StatusPill } from "../components/StatusPill";
import { VoiceOrb } from "../components/VoiceOrb";
import { useApp } from "../state/AppContext";

export const LandingPage: React.FC = () => {
  const {
    orbState,
    micActive,
    micLevel,
    transcript,
    wsConnected,
    wsError,
    connectWs,
    toggleMic,
    sendTextTurn,
  } = useApp();

  const [chatInput, setChatInput] = useState("");
  const [tryOpen, setTryOpen] = useState(false);

  useEffect(() => {
    if (tryOpen && !wsConnected) {
      connectWs(true);
    }
  }, [tryOpen, wsConnected, connectWs]);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    if (!tryOpen) setTryOpen(true);
    sendTextTurn(chatInput);
    setChatInput("");
  };

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      <NavBar />

      <main className="flex-1">
        {/* Hero */}
        <section className="mx-auto max-w-5xl px-4 sm:px-6 pt-16 pb-20 text-center">
          <div className="inline-flex items-center gap-2 mb-6">
            <StatusPill tone="accent">
              <Sparkles size={13} />
              Built with Gemini Live Native Audio
            </StatusPill>
          </div>

          <h1 className="text-4xl sm:text-6xl font-bold tracking-tight text-ink leading-[1.08]">
            Just say it. It&apos;s booked.
          </h1>
          <p className="mt-5 text-lg sm:text-xl text-ink-secondary max-w-2xl mx-auto">
            The voice-first udhaar ledger and inventory assistant for Indian kirana stores and MSME
            distributors. Speak naturally in Hindi, Hinglish, or Tamil.
          </p>

          <div className="mt-10 flex flex-wrap items-center justify-center gap-4">
            <Link to="/signup">
              <Button variant="primary" size="lg">
                Get started
                <ArrowRight size={18} />
              </Button>
            </Link>
            <Link to="/demo">
              <Button variant="secondary" size="lg">
                <Play size={16} />
                Watch demo
              </Button>
            </Link>
          </div>

          {/* Interactive Voice Orb & Lightweight Try-it Area */}
          <Card glass className="mt-14 p-6 sm:p-8 max-w-2xl mx-auto text-left">
            <div className="flex flex-col sm:flex-row items-center gap-6">
              <div className="shrink-0">
                <VoiceOrb
                  state={orbState}
                  micActive={micActive}
                  micLevel={micLevel}
                  size="md"
                  onClick={() => {
                    setTryOpen(true);
                    toggleMic();
                  }}
                />
              </div>

              <div className="flex-1 w-full space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                    Try it live (Demo Sandbox)
                  </span>
                  <StatusPill tone={wsConnected ? "success" : "neutral"}>
                    {wsConnected ? "Live ready" : "Tap orb or send a message"}
                  </StatusPill>
                </div>

                {wsError && (
                  <p className="text-xs text-red-600 dark:text-red-400">{wsError}</p>
                )}

                <div className="h-28 overflow-y-auto rounded-2xl bg-canvas/70 border border-hairline p-3 space-y-2 text-sm">
                  {transcript.length === 0 ? (
                    <p className="text-xs text-ink-secondary">
                      Try: &ldquo;Sharma ji ko 5 kilo cheeni udhaar likh do... nahi, 7 kilo.&rdquo;
                    </p>
                  ) : (
                    transcript.slice(-4).map((m) => (
                      <div
                        key={m.id}
                        className={`flex ${m.speaker === "user" ? "justify-end" : "justify-start"}`}
                      >
                        <span
                          className={`rounded-2xl px-3 py-1.5 text-xs max-w-[85%] ${
                            m.speaker === "user"
                              ? "bg-accent text-white"
                              : "bg-surface border border-hairline text-ink"
                          }`}
                        >
                          {m.text}
                        </span>
                      </div>
                    ))
                  )}
                </div>

                <form onSubmit={handleSend} className="flex gap-2">
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Type in Hinglish or Tamil to test..."
                    className="flex-1 rounded-2xl border border-hairline bg-surface px-4 py-2.5 text-sm text-ink placeholder:text-ink-secondary/60 focus:outline-none focus:ring-2 focus:ring-accent"
                  />
                  <Button type="submit" size="sm" aria-label="Send message">
                    <Send size={15} />
                  </Button>
                </form>
              </div>
            </div>
          </Card>
        </section>

        {/* Three Feature Sections */}
        <section id="features" className="mx-auto max-w-6xl px-4 sm:px-6 py-16 border-t border-hairline">
          <div className="grid gap-6 md:grid-cols-3">
            <Card className="p-7 space-y-3">
              <div className="h-11 w-11 rounded-2xl bg-accent/10 text-accent flex items-center justify-center">
                <Languages size={22} />
              </div>
              <h2 className="text-lg font-semibold">Speak naturally in Hindi, Hinglish &amp; Tamil</h2>
              <p className="text-sm text-ink-secondary leading-relaxed">
                Switch languages mid-conversation. Bol-Khata understands shop-floor slang,
                mid-sentence corrections, and local item names without rigid commands.
              </p>
            </Card>

            <Card className="p-7 space-y-3">
              <div className="h-11 w-11 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <ShieldCheck size={22} />
              </div>
              <h2 className="text-lg font-semibold">Safe by design with read-back &amp; undo</h2>
              <p className="text-sm text-ink-secondary leading-relaxed">
                Every credit entry is read back before committing. Deterministic rules enforce
                credit limits, duplicate checks, and append-only reversing entries.
              </p>
            </Card>

            <Card className="p-7 space-y-3">
              <div className="h-11 w-11 rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                <Activity size={22} />
              </div>
              <h2 className="text-lg font-semibold">Live visibility &amp; owner approvals</h2>
              <p className="text-sm text-ink-secondary leading-relaxed">
                Watch customer khata balances, stock levels, and tool latencies update in real time.
                Over-limit requests pause cleanly for one-tap owner approval.
              </p>
            </Card>
          </div>
        </section>

        {/* How It Works in 4 Steps */}
        <section id="how-it-works" className="mx-auto max-w-5xl px-4 sm:px-6 py-16 border-t border-hairline">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-center mb-10">
            How it works
          </h2>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { step: "01", title: "Tap & speak", desc: "Say the customer, item, and quantity in your own language." },
              { step: "02", title: "Smart disambiguation", desc: "If two customers share a name, Bol-Khata asks which one." },
              { step: "03", title: "Voice read-back", desc: "Confirm with a quick 'haan' or 'yes' before any write." },
              { step: "04", title: "Instant khata sync", desc: "Ledger, stock, and purchase orders update across every device." },
            ].map((item) => (
              <Card key={item.step} className="p-6 space-y-2">
                <span className="text-xs font-semibold text-accent">{item.step}</span>
                <h3 className="text-base font-semibold">{item.title}</h3>
                <p className="text-sm text-ink-secondary">{item.desc}</p>
              </Card>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-hairline py-8 px-4 sm:px-6 text-center text-xs text-ink-secondary">
        <div className="mx-auto max-w-6xl flex flex-col sm:flex-row items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 size={14} className="text-emerald-600" />
            Bol-Khata • Voice-First Ledger for Kirana &amp; MSME Distributors
          </span>
          <div className="flex items-center gap-5">
            <Link to="/demo" className="hover:text-ink">Demo Guide</Link>
            <Link to="/signin" className="hover:text-ink">Sign in</Link>
            <Link to="/signup" className="hover:text-ink">Create Account</Link>
          </div>
        </div>
      </footer>
    </div>
  );
};
