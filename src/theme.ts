import type { UiTheme } from "./api";

const ACCENTS: Record<
  UiTheme["accentId"],
  { main: string; soft: string }
> = {
  forest: { main: "#2d6a4f", soft: "rgba(45, 106, 79, 0.14)" },
  ocean: { main: "#1565c0", soft: "rgba(21, 101, 192, 0.14)" },
  plum: { main: "#6d4c7d", soft: "rgba(109, 76, 125, 0.16)" },
  amber: { main: "#b45309", soft: "rgba(180, 83, 9, 0.14)" },
  slate: { main: "#475569", soft: "rgba(71, 85, 105, 0.14)" },
};

const LIGHT = {
  bg: "#f4f2ee",
  bgElevated: "#ffffff",
  text: "#1a1a18",
  muted: "#6b6a66",
  border: "rgba(26, 26, 24, 0.1)",
  shadow: "0 12px 40px rgba(20, 30, 25, 0.08)",
  glow: "rgba(120, 160, 140, 0.08)",
};

const DARK = {
  bg: "#141615",
  bgElevated: "#1c1f1d",
  text: "#ecebe8",
  muted: "#9a9893",
  border: "rgba(236, 235, 232, 0.1)",
  shadow: "0 12px 40px rgba(0, 0, 0, 0.35)",
  glow: "rgba(120, 160, 140, 0.06)",
};

function applyPalette(isDark: boolean) {
  const p = isDark ? DARK : LIGHT;
  const root = document.documentElement;
  root.style.setProperty("--bg", p.bg);
  root.style.setProperty("--bg-elevated", p.bgElevated);
  root.style.setProperty("--text", p.text);
  root.style.setProperty("--muted", p.muted);
  root.style.setProperty("--border", p.border);
  root.style.setProperty("--shadow", p.shadow);
  root.style.setProperty("--bg-glow", p.glow);
}

/** Call when theme or system preference changes. */
export function applyUiTheme(theme: UiTheme) {
  const root = document.documentElement;
  root.dataset.appearance = theme.appearance;
  root.dataset.accent = theme.accentId;

  const accent = ACCENTS[theme.accentId] ?? ACCENTS.forest;
  root.style.setProperty("--accent", accent.main);
  root.style.setProperty("--accent-soft", accent.soft);

  const prefersDark =
    typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches;

  if (theme.appearance === "light") {
    applyPalette(false);
  } else if (theme.appearance === "dark") {
    applyPalette(true);
  } else {
    applyPalette(prefersDark);
  }
}

export function subscribeSystemTheme(onChange: () => void): () => void {
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  const handler = () => onChange();
  mq.addEventListener("change", handler);
  return () => mq.removeEventListener("change", handler);
}
