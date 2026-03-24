import { forwardRef, useEffect, useState } from "react";
import { searchGlobal, type SearchHit } from "../api";

type Props = {
  onSelectJournalDate: (iso: string) => void;
  onSelectWorkoutDay: (iso: string) => void;
  /** Food display name to match in the nutrition food search. */
  onSelectFood: (foodName: string) => void;
  onSearchError?: (message: string) => void;
};

export const GlobalSearch = forwardRef<HTMLInputElement, Props>(function GlobalSearch(
  { onSelectJournalDate, onSelectWorkoutDay, onSelectFood, onSearchError },
  forwardedRef,
) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);

  const listId = "global-search-results";

  useEffect(() => {
    const t = setTimeout(async () => {
      const s = q.trim();
      if (s.length < 2) {
        setHits([]);
        setSearching(false);
        return;
      }
      setSearching(true);
      try {
        const h = await searchGlobal(s);
        setHits(h);
      } catch (e) {
        setHits([]);
        onSearchError?.(String(e));
      } finally {
        setSearching(false);
      }
    }, 280);
    return () => clearTimeout(t);
  }, [q, onSearchError]);

  useEffect(() => {
    setOpen(q.trim().length >= 2 && hits.length > 0);
  }, [q, hits.length]);

  const onPick = (hit: SearchHit) => {
    setQ("");
    setHits([]);
    setOpen(false);
    if (hit.kind === "journal" && hit.date) {
      onSelectJournalDate(hit.date);
      return;
    }
    if ((hit.kind === "workout" || hit.kind === "workoutExercise") && hit.date) {
      onSelectWorkoutDay(hit.date);
      return;
    }
    if (hit.kind === "food") {
      onSelectFood(hit.label);
      return;
    }
    if (hit.kind === "template") {
      scrollToTraining();
    }
  };

  function scrollToTraining() {
    document.getElementById("training-panel")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  return (
    <div className="global-search">
      <label className="global-search__label" htmlFor="global-search-input">
        <span className="global-search__icon" aria-hidden>
          ⌕
        </span>
        <input
          ref={forwardedRef}
          id="global-search-input"
          type="search"
          className="global-search__input"
          placeholder="Search journal, foods, workouts…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onFocus={() => q.trim().length >= 2 && hits.length > 0 && setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setOpen(false);
              setQ("");
            }
          }}
          autoComplete="off"
          aria-label="Search journal entries, foods, workouts, and templates"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-busy={searching}
          aria-describedby="search-shortcut-hint"
        />
        {searching && (
          <span className="global-search__spinner" aria-hidden>
            <span className="loading-dot" />
          </span>
        )}
      </label>
      <p id="search-shortcut-hint" className="visually-hidden">
        Press Ctrl K or Command K to focus this search field.
      </p>
      {open && hits.length > 0 && (
        <ul id={listId} className="global-search__results" role="listbox">
          {hits.map((h, i) => (
            <li key={`${h.kind}-${h.id}-${h.date ?? ""}-${i}`} role="presentation">
              <button
                type="button"
                className="global-search__hit"
                role="option"
                onClick={() => onPick(h)}
              >
                <span className="global-search__kind">{kindLabel(h.kind)}</span>
                <span className="global-search__hit-title">{h.label}</span>
                <span className="global-search__detail muted small">{h.detail}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
});

function kindLabel(kind: string): string {
  switch (kind) {
    case "journal":
      return "Journal";
    case "food":
      return "Food";
    case "workout":
      return "Workout";
    case "workoutExercise":
      return "Exercise";
    case "template":
      return "Template";
    default:
      return kind;
  }
}
