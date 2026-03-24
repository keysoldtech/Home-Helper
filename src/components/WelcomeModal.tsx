import { useEffect, useRef } from "react";

const STORAGE_KEY = "wellness_journal_onboarding_dismissed_v1";

type Props = {
  open: boolean;
  onDismiss: () => void;
};

export function WelcomeModal({ open, onDismiss }: Props) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) closeRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onDismiss();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onDismiss]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onDismiss();
      }}
    >
      <div
        className="modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="welcome-title"
        aria-describedby="welcome-desc"
      >
        <h2 id="welcome-title" className="modal-dialog__title">
          Welcome to Wellness Journal
        </h2>
        <div id="welcome-desc" className="modal-dialog__body">
          <p>
            Everything stays <strong>on this device</strong> in a local database. No account, no cloud
            required.
          </p>
          <ul className="modal-dialog__list">
            <li>
              <strong>Journal &amp; calendar</strong> — pick a day in the sidebar; your note saves as you type.
            </li>
            <li>
              <strong>Nutrition &amp; training</strong> — log meals and workouts; drag the ⋮⋮ handles to reorder
              sections.
            </li>
            <li>
              <strong>Search</strong> — use the box below the title (
              <kbd className="kbd">⌘</kbd>
              <kbd className="kbd">K</kbd> or <kbd className="kbd">Ctrl</kbd>
              <kbd className="kbd">K</kbd>) to find entries fast.
            </li>
            <li>
              <strong>Backup</strong> — export JSON or copy the database from Data &amp; backup when you want a
              safety net.
            </li>
          </ul>
        </div>
        <div className="modal-dialog__actions">
          <button ref={closeRef} type="button" className="btn-primary" onClick={onDismiss}>
            Get started
          </button>
        </div>
      </div>
    </div>
  );
}

export function shouldShowWelcome(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== "1";
  } catch {
    return false;
  }
}

export function dismissWelcomePersist(): void {
  try {
    localStorage.setItem(STORAGE_KEY, "1");
  } catch {
    /* ignore */
  }
}
