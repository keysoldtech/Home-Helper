import { useEffect, useState } from "react";
import {
  workoutCreate,
  workoutDelete,
  workoutUpdate,
  workoutsListDay,
  type ExerciseInput,
  type Workout,
} from "../api";

type Props = {
  date: string;
  /** When this increments, scroll training panel into view. */
  focusPulse?: number;
};

const emptyExercise = (): ExerciseInput => ({
  name: "",
  sets: null,
  reps: null,
  weightKg: null,
  notes: "",
});

export function WorkoutPanel({ date, focusPulse = 0 }: Props) {
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [openId, setOpenId] = useState<number | null>(null);
  const [draft, setDraft] = useState<{
    title: string;
    durationMin: string;
    notes: string;
    exercises: ExerciseInput[];
  } | null>(null);
  const [newTitle, setNewTitle] = useState("Training");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const w = await workoutsListDay(date);
        if (!cancelled) setWorkouts(w);
      } catch {
        if (!cancelled) setWorkouts([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [date]);

  useEffect(() => {
    if (focusPulse === 0) return;
    requestAnimationFrame(() => {
      document.getElementById("training-panel")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  }, [focusPulse]);

  const startEdit = (w: Workout) => {
    setOpenId(w.id);
    setDraft({
      title: w.title,
      durationMin: w.durationMin != null ? String(w.durationMin) : "",
      notes: w.notes,
      exercises:
        w.exercises.length > 0
          ? w.exercises.map((ex) => ({
              name: ex.name,
              sets: ex.sets,
              reps: ex.reps,
              weightKg: ex.weightKg,
              notes: ex.notes,
            }))
          : [emptyExercise()],
    });
  };

  const cancelEdit = () => {
    setOpenId(null);
    setDraft(null);
  };

  const saveWorkout = async () => {
    if (!draft || openId == null) return;
    const duration =
      draft.durationMin.trim() === "" ? null : Math.round(Number(draft.durationMin));
    if (duration != null && (!Number.isFinite(duration) || duration < 0)) return;
    const updated = await workoutUpdate(openId, draft.title, duration, draft.notes, draft.exercises);
    setWorkouts((prev) => prev.map((w) => (w.id === updated.id ? updated : w)));
    cancelEdit();
  };

  const addWorkout = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title) return;
    const w = await workoutCreate(date, title, null, "");
    setWorkouts((prev) => [...prev, w]);
    setNewTitle("Training");
    startEdit(w);
  };

  const removeWorkout = async (id: number) => {
    await workoutDelete(id);
    setWorkouts((prev) => prev.filter((w) => w.id !== id));
    if (openId === id) cancelEdit();
  };

  return (
    <div className="panel workout-panel" id="training-panel">
      <div className="panel__head panel__head--row">
        <h2 className="panel__title">Training</h2>
      </div>

      <form className="workout-new" onSubmit={addWorkout}>
        <input
          type="text"
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          placeholder="Workout name"
        />
        <button type="submit" className="btn-primary">
          Add workout
        </button>
      </form>

      <ul className="workout-list">
        {workouts.length === 0 ? (
          <li className="muted small">No workouts for this day.</li>
        ) : (
          workouts.map((w) => (
            <li key={w.id} className="workout-card">
              <div className="workout-card__head">
                <button
                  type="button"
                  className="workout-card__title"
                  onClick={() => (openId === w.id ? cancelEdit() : startEdit(w))}
                >
                  {w.title}
                  {w.durationMin != null && (
                    <span className="muted small"> · {w.durationMin} min</span>
                  )}
                </button>
                <div className="workout-card__actions">
                  <button type="button" className="btn-text btn-small" onClick={() => startEdit(w)}>
                    Edit
                  </button>
                  <button
                    type="button"
                    className="btn-text btn-small danger"
                    onClick={() => removeWorkout(w.id)}
                  >
                    Delete
                  </button>
                </div>
              </div>
              {w.notes && openId !== w.id && <p className="workout-notes small">{w.notes}</p>}
              {openId === w.id && draft && (
                <div className="workout-editor">
                  <label className="workout-editor__field">
                    Title
                    <input
                      value={draft.title}
                      onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                    />
                  </label>
                  <label className="workout-editor__field">
                    Duration (min)
                    <input
                      type="number"
                      min={0}
                      value={draft.durationMin}
                      onChange={(e) => setDraft({ ...draft, durationMin: e.target.value })}
                      placeholder="Optional"
                    />
                  </label>
                  <label className="workout-editor__field workout-editor__field--full">
                    Notes
                    <textarea
                      rows={2}
                      value={draft.notes}
                      onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                    />
                  </label>
                  <div className="workout-exercises">
                    <span className="small muted">Exercises</span>
                    {draft.exercises.map((ex, idx) => (
                      <div key={idx} className="exercise-row">
                        <input
                          placeholder="Exercise"
                          value={ex.name}
                          onChange={(e) => {
                            const next = [...draft.exercises];
                            next[idx] = { ...ex, name: e.target.value };
                            setDraft({ ...draft, exercises: next });
                          }}
                        />
                        <input
                          type="number"
                          placeholder="Sets"
                          className="exercise-row__num"
                          value={ex.sets ?? ""}
                          onChange={(e) => {
                            const v = e.target.value;
                            const next = [...draft.exercises];
                            next[idx] = {
                              ...ex,
                              sets: v === "" ? null : Math.round(Number(v)),
                            };
                            setDraft({ ...draft, exercises: next });
                          }}
                        />
                        <input
                          type="number"
                          placeholder="Reps"
                          className="exercise-row__num"
                          value={ex.reps ?? ""}
                          onChange={(e) => {
                            const v = e.target.value;
                            const next = [...draft.exercises];
                            next[idx] = {
                              ...ex,
                              reps: v === "" ? null : Math.round(Number(v)),
                            };
                            setDraft({ ...draft, exercises: next });
                          }}
                        />
                        <input
                          type="number"
                          placeholder="kg"
                          step={0.5}
                          className="exercise-row__num"
                          value={ex.weightKg ?? ""}
                          onChange={(e) => {
                            const v = e.target.value;
                            const next = [...draft.exercises];
                            next[idx] = {
                              ...ex,
                              weightKg: v === "" ? null : Number(v),
                            };
                            setDraft({ ...draft, exercises: next });
                          }}
                        />
                        <button
                          type="button"
                          className="btn-icon"
                          aria-label="Remove exercise"
                          onClick={() => {
                            const next = draft.exercises.filter((_, i) => i !== idx);
                            setDraft({
                              ...draft,
                              exercises: next.length ? next : [emptyExercise()],
                            });
                          }}
                        >
                          ×
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      className="btn-text btn-small"
                      onClick={() =>
                        setDraft({ ...draft, exercises: [...draft.exercises, emptyExercise()] })
                      }
                    >
                      + Add exercise
                    </button>
                  </div>
                  <div className="workout-editor__actions">
                    <button type="button" className="btn-primary" onClick={saveWorkout}>
                      Save workout
                    </button>
                    <button type="button" className="btn-text" onClick={cancelEdit}>
                      Close
                    </button>
                  </div>
                </div>
              )}
              {openId !== w.id && w.exercises.length > 0 && (
                <ul className="workout-exercise-summary">
                  {w.exercises.map((ex) => (
                    <li key={ex.id}>
                      <strong>{ex.name}</strong>
                      {ex.sets != null && ex.reps != null && (
                        <span className="muted small">
                          {" "}
                          {ex.sets}×{ex.reps}
                        </span>
                      )}
                      {ex.weightKg != null && (
                        <span className="muted small"> @ {ex.weightKg} kg</span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))
        )}
      </ul>
    </div>
  );
}
