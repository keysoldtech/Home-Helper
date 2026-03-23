import { useEffect, useState } from "react";
import {
  workoutApplyTemplate,
  workoutTemplateCreate,
  workoutTemplateDelete,
  workoutTemplateUpdate,
  workoutTemplatesList,
  type ExerciseInput,
  type WorkoutTemplate,
} from "../api";

type Props = {
  selectedDate: string;
  onApplied: () => void;
};

const emptyExercise = (): ExerciseInput => ({
  name: "",
  sets: null,
  reps: null,
  weightKg: null,
  notes: "",
});

export function WorkoutTemplatesPanel({ selectedDate, onApplied }: Props) {
  const [templates, setTemplates] = useState<WorkoutTemplate[]>([]);
  const [openId, setOpenId] = useState<number | null>(null);
  const [draft, setDraft] = useState<{
    name: string;
    notes: string;
    exercises: ExerciseInput[];
  } | null>(null);
  const [newName, setNewName] = useState("My program");

  const load = async () => {
    setTemplates(await workoutTemplatesList());
  };

  useEffect(() => {
    void load();
  }, []);

  const startEdit = (t: WorkoutTemplate) => {
    setOpenId(t.id);
    setDraft({
      name: t.name,
      notes: t.notes,
      exercises:
        t.exercises.length > 0
          ? t.exercises.map((ex) => ({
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

  const saveTemplate = async () => {
    if (!draft || openId == null) return;
    const updated = await workoutTemplateUpdate(openId, draft.name, draft.notes, draft.exercises);
    setTemplates((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
    cancelEdit();
  };

  const addTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newName.trim();
    if (!name) return;
    const t = await workoutTemplateCreate(name);
    setTemplates((prev) => [...prev, t]);
    setNewName("My program");
    startEdit(t);
  };

  const removeTemplate = async (id: number) => {
    await workoutTemplateDelete(id);
    setTemplates((prev) => prev.filter((x) => x.id !== id));
    if (openId === id) cancelEdit();
  };

  const applyToday = async (templateId: number) => {
    await workoutApplyTemplate(selectedDate, templateId);
    onApplied();
  };

  return (
    <div className="template-block">
      <h3 className="template-block__title">Workout templates</h3>
      <p className="muted small template-block__hint">
        Reusable exercise lists. &quot;Use today&quot; copies the template into Training for the selected day.
      </p>

      <form className="template-new" onSubmit={addTemplate}>
        <input
          type="text"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="New template name"
        />
        <button type="submit" className="btn-primary btn-small">
          Create
        </button>
      </form>

      <ul className="template-list">
        {templates.length === 0 ? (
          <li className="muted small">No templates yet.</li>
        ) : (
          templates.map((t) => (
            <li key={t.id} className="template-card">
              <div className="template-card__head">
                <button
                  type="button"
                  className="template-card__name"
                  onClick={() => (openId === t.id ? cancelEdit() : startEdit(t))}
                >
                  {t.name}
                </button>
                <div className="template-card__actions">
                  <button type="button" className="btn-text btn-small" onClick={() => applyToday(t.id)}>
                    Use today
                  </button>
                  <button type="button" className="btn-text btn-small danger" onClick={() => removeTemplate(t.id)}>
                    Delete
                  </button>
                </div>
              </div>
              {openId === t.id && draft && (
                <div className="workout-editor template-editor">
                  <label className="workout-editor__field">
                    Name
                    <input
                      value={draft.name}
                      onChange={(e) => setDraft({ ...draft, name: e.target.value })}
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
                            next[idx] = { ...ex, sets: v === "" ? null : Math.round(Number(v)) };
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
                            next[idx] = { ...ex, reps: v === "" ? null : Math.round(Number(v)) };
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
                            next[idx] = { ...ex, weightKg: v === "" ? null : Number(v) };
                            setDraft({ ...draft, exercises: next });
                          }}
                        />
                        <button
                          type="button"
                          className="btn-icon"
                          aria-label="Remove exercise"
                          onClick={() => {
                            const next = draft.exercises.filter((_, i) => i !== idx);
                            setDraft({ ...draft, exercises: next.length ? next : [emptyExercise()] });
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
                    <button type="button" className="btn-primary" onClick={saveTemplate}>
                      Save template
                    </button>
                    <button type="button" className="btn-text" onClick={cancelEdit}>
                      Close
                    </button>
                  </div>
                </div>
              )}
              {openId !== t.id && t.exercises.length > 0 && (
                <ul className="template-exercise-summary">
                  {t.exercises.map((ex) => (
                    <li key={ex.id}>
                      {ex.name}
                      {ex.sets != null && ex.reps != null && (
                        <span className="muted small">
                          {" "}
                          {ex.sets}×{ex.reps}
                        </span>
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
