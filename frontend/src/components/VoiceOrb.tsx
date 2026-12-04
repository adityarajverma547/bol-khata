import React from "react";
import { Loader2, Mic, MicOff, Volume2 } from "lucide-react";
import type { OrbState } from "../types";

interface VoiceOrbProps {
  state: OrbState;
  micActive: boolean;
  micLevel?: number;
  size?: "md" | "lg";
  onClick?: () => void;
}

export const VoiceOrb: React.FC<VoiceOrbProps> = ({
  state,
  micActive,
  micLevel = 0,
  size = "lg",
  onClick,
}) => {
  const dims = size === "lg" ? "w-32 h-32 sm:w-36 sm:h-36" : "w-24 h-24";
  const iconSize = size === "lg" ? 34 : 26;

  const stateClass =
    state === "listening"
      ? "orb-listening"
      : state === "thinking"
      ? "orb-thinking"
      : state === "speaking"
      ? "orb-speaking"
      : "orb-idle";

  const gradient =
    state === "speaking"
      ? "from-emerald-500 via-teal-500 to-accent"
      : state === "thinking"
      ? "from-amber-500 via-accent to-indigo-500"
      : micActive
      ? "from-accent via-blue-500 to-cyan-400"
      : "from-accent/90 via-blue-600 to-indigo-600";

  const label =
    state === "listening"
      ? "Listening — tap to mute"
      : state === "thinking"
      ? "Thinking..."
      : state === "speaking"
      ? "Speaking — tap to interrupt"
      : "Tap to speak";

  const scaleBoost = micActive ? 1 + micLevel * 0.12 : 1;

  return (
    <div className="flex flex-col items-center gap-3">
      <button
        type="button"
        onClick={onClick}
        aria-label={label}
        style={{ transform: `scale(${scaleBoost})` }}
        className={`relative ${dims} rounded-full bg-gradient-to-br ${gradient} text-white shadow-apple-lg flex items-center justify-center transition-transform duration-150 focus:outline-none focus-visible:ring-4 focus-visible:ring-accent/40 ${stateClass}`}
      >
        <span className="absolute inset-1.5 rounded-full bg-white/10 backdrop-blur-sm pointer-events-none" />
        <span className="relative z-10">
          {state === "thinking" ? (
            <Loader2 size={iconSize} className="animate-spin" />
          ) : state === "speaking" ? (
            <Volume2 size={iconSize} />
          ) : micActive ? (
            <Mic size={iconSize} />
          ) : (
            <MicOff size={iconSize} className="opacity-90" />
          )}
        </span>
      </button>
      <span className="text-xs font-medium tracking-wide text-ink-secondary">{label}</span>
    </div>
  );
};
