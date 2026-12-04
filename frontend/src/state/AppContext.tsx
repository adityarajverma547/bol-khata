import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { api } from "../api/client";
import type { DashboardState, OrbState, Shop, TranscriptMessage, User } from "../types";

interface AppContextValue {
  user: User | null;
  shop: Shop | null;
  authLoading: boolean;
  dashboard: DashboardState | null;
  orbState: OrbState;
  micActive: boolean;
  micLevel: number;
  wsConnected: boolean;
  wsError: string | null;
  isOffline: boolean;
  transcript: TranscriptMessage[];
  lastLatencyMs: number | null;
  avgLatencyMs: number | null;
  refreshAuth: () => Promise<void>;
  refreshState: () => Promise<void>;
  signOut: () => Promise<void>;
  startDemoSession: () => Promise<void>;
  connectWs: (demoQuery?: boolean) => void;
  toggleMic: () => Promise<void>;
  sendTextTurn: (text: string) => void;
  clearError: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [shop, setShop] = useState<Shop | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [dashboard, setDashboard] = useState<DashboardState | null>(null);

  const [orbState, setOrbState] = useState<OrbState>("idle");
  const [micActive, setMicActive] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [wsConnected, setWsConnected] = useState(false);
  const [wsError, setWsError] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [transcript, setTranscript] = useState<TranscriptMessage[]>([]);
  const [latencies, setLatencies] = useState<number[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const captureCtxRef = useRef<AudioContext | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const playCtxRef = useRef<AudioContext | null>(null);
  const nextPlayTimeRef = useRef(0);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const isSpeakingRef = useRef(false);
  const silenceTimerRef = useRef<number | null>(null);
  const thinkingTimeoutRef = useRef<number | null>(null);

  const setOrbThinkingSafe = useCallback(() => {
    setOrbState("thinking");
    if (thinkingTimeoutRef.current) window.clearTimeout(thinkingTimeoutRef.current);
    thinkingTimeoutRef.current = window.setTimeout(() => {
      setOrbState((prev) =>
        prev === "thinking" ? (micStreamRef.current ? "listening" : "idle") : prev
      );
    }, 5000);
  }, []);

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  const stopPlayback = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // ignore
      }
    }
    activeSourcesRef.current = [];
    if (playCtxRef.current) {
      nextPlayTimeRef.current = playCtxRef.current.currentTime;
    }
    setOrbState((prev) => (prev === "speaking" ? (micActive ? "listening" : "idle") : prev));
  }, [micActive]);

  const playPcm24k = useCallback(
    (base64Data: string) => {
      if (!playCtxRef.current) {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        playCtxRef.current = new AudioCtx({ sampleRate: 24000 });
      }
      const ctx = playCtxRef.current;
      if (ctx.state === "suspended") {
        ctx.resume();
      }

      const bin = atob(base64Data);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const int16 = new Int16Array(bytes.buffer);
      const float32 = new Float32Array(int16.length);
      for (let i = 0; i < int16.length; i++) float32[i] = int16[i] / 32768.0;

      const buffer = ctx.createBuffer(1, float32.length, 24000);
      buffer.getChannelData(0).set(float32);

      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(ctx.destination);

      const now = ctx.currentTime;
      if (nextPlayTimeRef.current < now) nextPlayTimeRef.current = now;
      src.start(nextPlayTimeRef.current);
      nextPlayTimeRef.current += buffer.duration;

      activeSourcesRef.current.push(src);
      setOrbState("speaking");

      src.onended = () => {
        activeSourcesRef.current = activeSourcesRef.current.filter((s) => s !== src);
        if (activeSourcesRef.current.length === 0) {
          setOrbState(micStreamRef.current ? "listening" : "idle");
        }
      };
    },
    []
  );

  const appendTranscript = useCallback((speaker: "user" | "agent", text: string) => {
    setTranscript((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.speaker === speaker) {
        const sep = last.text.endsWith(" ") || text.startsWith(" ") ? "" : " ";
        return [
          ...prev.slice(0, -1),
          { ...last, text: last.text + sep + text },
        ];
      }
      return [
        ...prev,
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          speaker,
          text,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        },
      ];
    });
  }, []);

  const stopMic = useCallback(() => {
    setMicActive(false);
    setMicLevel(0);
    if (workletNodeRef.current) {
      workletNodeRef.current.disconnect();
      workletNodeRef.current = null;
    }
    if (captureCtxRef.current) {
      captureCtxRef.current.close();
      captureCtxRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    setOrbState("idle");
  }, []);

  const connectWs = useCallback(
    (demoQuery = false) => {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        return;
      }
      if (wsRef.current) {
        wsRef.current.close();
      }

      const proto = window.location.protocol === "https:" ? "wss" : "ws";
      const qs = demoQuery ? "?demo=1" : "";
      const ws = new WebSocket(`${proto}://${window.location.host}/ws${qs}`);
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        setWsError(null);
      };

      ws.onmessage = (evt) => {
        const msg = JSON.parse(evt.data);
        if (msg.type === "state") {
          setDashboard(msg.state);
        } else if (msg.type === "transcript") {
          appendTranscript(msg.speaker, msg.text);
          if (msg.speaker === "user") {
            setOrbThinkingSafe();
          }
        } else if (msg.type === "audio") {
          if (thinkingTimeoutRef.current) window.clearTimeout(thinkingTimeoutRef.current);
          playPcm24k(msg.data);
        } else if (msg.type === "interrupted") {
          stopPlayback();
        } else if (msg.type === "turn_complete") {
          if (activeSourcesRef.current.length === 0) {
            setOrbState(micStreamRef.current ? "listening" : "idle");
          }
        } else if (msg.type === "latency") {
          setLatencies((prev) => [...prev.slice(-19), Math.round(msg.latency_ms)]);
        } else if (msg.type === "error") {
          setWsError(msg.message);
          setOrbState("idle");
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        stopMic();
      };

      ws.onerror = () => {
        setWsError("Unable to reach voice server. Check your connection.");
      };
    },
    [appendTranscript, playPcm24k, stopMic, stopPlayback]
  );

  const toggleMic = useCallback(async () => {
    if (micActive) {
      stopMic();
      return;
    }
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      connectWs(!user);
    }
    try {
      // Pre-warm 24 kHz playback AudioContext on user gesture for instant first-byte playback
      if (!playCtxRef.current) {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        playCtxRef.current = new AudioCtx({ sampleRate: 24000 });
      }
      if (playCtxRef.current.state === "suspended") {
        await playCtxRef.current.resume();
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          sampleRate: 16000,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      micStreamRef.current = stream;
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioCtx({ sampleRate: 16000 });
      captureCtxRef.current = ctx;
      await ctx.audioWorklet.addModule("/pcm-processor.js");

      const source = ctx.createMediaStreamSource(stream);
      const worklet = new AudioWorkletNode(ctx, "pcm-processor");
      workletNodeRef.current = worklet;

      worklet.port.onmessage = (e) => {
        const { pcm, rms } = e.data;
        setMicLevel(Math.min(1, rms * 4));

        if (rms > 0.08) {
          if (!isSpeakingRef.current) {
            isSpeakingRef.current = true;
            if (activeSourcesRef.current.length > 0) stopPlayback();
          }
          if (silenceTimerRef.current) window.clearTimeout(silenceTimerRef.current);
          silenceTimerRef.current = window.setTimeout(() => {
            isSpeakingRef.current = false;
            if (wsRef.current?.readyState === WebSocket.OPEN) {
              wsRef.current.send(JSON.stringify({ type: "speech_end" }));
            }
          }, 300);
        }

        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(pcm);
        }
      };

      source.connect(worklet);
      const silentGain = ctx.createGain();
      silentGain.gain.value = 0;
      worklet.connect(silentGain);
      silentGain.connect(ctx.destination);

      setMicActive(true);
      setOrbState("listening");
      setWsError(null);
    } catch (err: any) {
      setWsError(err?.message || "Microphone permission denied.");
    }
  }, [connectWs, micActive, stopMic, stopPlayback, user]);

  const sendTextTurn = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
        connectWs(!user);
        setWsError("Connecting to voice agent... please resend in a moment.");
        return;
      }
      setOrbThinkingSafe();
      wsRef.current.send(JSON.stringify({ type: "text_turn", text: trimmed }));
    },
    [connectWs, setOrbThinkingSafe, user]
  );

  const refreshState = useCallback(async () => {
    try {
      const state = await api.getState();
      setDashboard(state);
    } catch {
      // ignore if unauthenticated
    }
  }, []);

  const refreshAuth = useCallback(async () => {
    setAuthLoading(true);
    try {
      const res = await api.me();
      setUser(res.user);
      setShop(res.shop);
      const state = await api.getState();
      setDashboard(state);
    } catch {
      setUser(null);
      setShop(null);
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const startDemoSession = useCallback(async () => {
    const res = await api.demoSignin();
    setUser(res.user);
    setShop(res.shop);
    const state = await api.getState();
    setDashboard(state);
    connectWs(false);
  }, [connectWs]);

  const signOut = useCallback(async () => {
    await api.signout();
    if (wsRef.current) wsRef.current.close();
    stopMic();
    setUser(null);
    setShop(null);
    setDashboard(null);
    setTranscript([]);
  }, [stopMic]);

  useEffect(() => {
    refreshAuth();
  }, [refreshAuth]);

  const lastLatencyMs = latencies.length > 0 ? latencies[latencies.length - 1] : null;
  const avgLatencyMs =
    latencies.length > 0
      ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length)
      : null;

  return (
    <AppContext.Provider
      value={{
        user,
        shop,
        authLoading,
        dashboard,
        orbState,
        micActive,
        micLevel,
        wsConnected,
        wsError,
        isOffline,
        transcript,
        lastLatencyMs,
        avgLatencyMs,
        refreshAuth,
        refreshState,
        signOut,
        startDemoSession,
        connectWs,
        toggleMic,
        sendTextTurn,
        clearError: () => setWsError(null),
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
