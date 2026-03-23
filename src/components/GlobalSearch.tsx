import { useEffect, useState } from "react";
import { searchGlobal, type SearchHit } from "../api";

type Props = {
  onSelectJournalDate: (iso: string) => void;
  onSelectWorkoutDay: (iso: string) => void;
  /** Food display name to match in the nutrition food search. */
  onSelectFood: (foodName: string) => void;
};

export function GlobalSearch({ onSelectJournalDate, onSelectWorkoutDay, onSelectFood }: Props) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const t = setTimeout(async () => {
      const s = q.trim();
      if (s.length < 2) {
        setHits([]);
        return;
      }
      try {
        const h = await searchGlobal(s);
        setHits(h);
      } catch {
        setHits([]);
      }
    }, 280);
    return () => clearTimeout(t);
  }, [q]);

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
      <label className="global-search__label">
        <span className="global-search__icon" aria-hidden>
          ⌕
        </span>
        <input
          type="search"
          className="global-search__input"
          placeholder="Search journal, foods, workouts…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onFocus={() => q.trim().length >= 2 && hits.length > 0 && setOpen(true)}
          autoComplete="off"
        />
      </label>
      {open && hits.length > 0 && (
        <ul className="global-search__results" role="listbox">
          {hits.map((h, i) => (
            <li key={`${h.kind}-${h.id}-${h.date ?? ""}-${i}`}>
              <button type="button" className="global-search__hit" onClick={() => onPick(h)}>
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
}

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
