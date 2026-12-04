import React from "react";

interface CardProps {
  children: React.ReactNode;
  className?: string;
  glass?: boolean;
}

export const Card: React.FC<CardProps> = ({ children, className = "", glass = false }) => {
  return (
    <div
      className={`rounded-3xl border border-hairline shadow-apple transition-all duration-200 ${
        glass ? "bg-surface-elevated backdrop-blur-xl" : "bg-surface"
      } ${className}`}
    >
      {children}
    </div>
  );
};
