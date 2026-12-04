import React from "react";
import { Link } from "react-router-dom";
import { BookOpen, Play } from "lucide-react";
import { Button } from "./Button";

export const NavBar: React.FC = () => {
  return (
    <header className="sticky top-0 z-40 border-b border-hairline bg-surface-elevated backdrop-blur-xl">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 sm:px-6 h-16">
        <Link to="/" className="flex items-center gap-2.5 text-ink font-semibold tracking-tight">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-white">
            <BookOpen size={18} />
          </span>
          <span className="text-lg">Bol-Khata</span>
        </Link>

        <nav className="hidden sm:flex items-center gap-6 text-sm text-ink-secondary">
          <a href="/#features" className="hover:text-ink transition-colors">
            Features
          </a>
          <a href="/#how-it-works" className="hover:text-ink transition-colors">
            How it works
          </a>
          <Link to="/demo" className="hover:text-ink transition-colors">
            Demo
          </Link>
        </nav>

        <div className="flex items-center gap-2.5">
          <Link to="/signin">
            <Button variant="ghost" size="sm">
              Sign in
            </Button>
          </Link>
          <Link to="/demo">
            <Button variant="secondary" size="sm" className="hidden sm:inline-flex">
              <Play size={14} />
              Demo
            </Button>
          </Link>
          <Link to="/signup">
            <Button variant="primary" size="sm">
              Get started
            </Button>
          </Link>
        </div>
      </div>
    </header>
  );
};
