import { useEffect, useState } from "react";
import { uiThemeGet, uiThemeSet, type UiTheme } from "../api";
import { applyUiTheme, subscribeSystemTheme } from "../theme";

const ACCENTS: { id: UiTheme["accentId"]; label: string }[] = [
  { id: "forest", label: "Forest" },
  { id: "ocean", label: "Ocean" },
  { id: "plum", label: "Plum" },
  { id: "amber", label: "Amber" },
  { id: "slate", label: "Slate" },
];

type Props = {
  onError: (message: string) => void;
};

export function ThemePanel({ onError }: Props) {
  const [theme, setTheme] = useState<UiTheme | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const t = await uiThemeGet();
        if (!cancelled) {
          setTheme(t);
          applyUiTheme(t);
        }
      } catch (e) {
        if (!cancelled) onError(String(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [onError]);

  useEffect(() => {
    if (!theme || theme.appearance !== "system") return;
    return subscribeSystemTheme(() => {
      void uiThemeGet()
        .then((t) => applyUiTheme(t))
        .catch(() => {});
    });
  }, [theme?.appearance]);

  const update = async (next: UiTheme) => {
    try {
      const saved = await uiThemeSet(next);
      setTheme(saved);
      applyUiTheme(saved);
    } catch (e) {
      onError(String(e));
    }
  };

  if (!theme) {
    return (
      <div className="widget theme-widget">
        <div className="widget__title">Appearance</div>
        <p className="muted small">Loading…</p>
      </div>
    );
  }

  return (
    <div className="widget theme-widget">
      <div className="widget__title">Appearance</div>
      <p className="widget__hint small">Saved on this device. “System” follows light/dark mode.</p>
      <div className="theme-row">
        <span className="small muted">Mode</span>
        <div className="theme-seg" role="group" aria-label="Color mode">
          {(
            [
              ["system", "Auto"],
              ["light", "Light"],
              ["dark", "Dark"],
            ] as const
          ).map(([v, label]) => (
            <button
              key={v}
              type="button"
              className={theme.appearance === v ? "is-active" : ""}
              onClick={() => update({ ...theme, appearance: v })}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="theme-row theme-row--accents">
        <span className="small muted">Accent</span>
        <div className="theme-accents" role="list">
          {ACCENTS.map((a) => (
            <button
              key={a.id}
              type="button"
              className={`theme-swatch theme-swatch--${a.id}${theme.accentId === a.id ? " is-selected" : ""}`}
              title={a.label}
              aria-label={`Accent ${a.label}`}
              aria-pressed={theme.accentId === a.id}
              onClick={() => update({ ...theme, accentId: a.id })}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
