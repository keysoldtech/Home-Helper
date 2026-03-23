import { useCallback, useEffect, useState } from "react";
import {
  foodCreate,
  foodsList,
  mealAddItem,
  mealDeleteItem,
  macroTargetsGet,
  macroTargetsSet,
  nutritionDay,
  type DayNutrition,
  type Food,
  type MacroTargets,
} from "../api";

const MEALS = ["Breakfast", "Lunch", "Dinner", "Snack", "Other"];

function round1(n: number): string {
  if (!Number.isFinite(n)) return "—";
  return (Math.round(n * 10) / 10).toString();
}

type Props = {
  date: string;
  /** When this increments, focus food search and optionally pre-select a food by name. */
  focusPulse?: number;
  pendingFoodName?: string;
};

export function NutritionPanel({ date, focusPulse = 0, pendingFoodName = "" }: Props) {
  const [data, setData] = useState<DayNutrition | null>(null);
  const [targetsEdit, setTargetsEdit] = useState<MacroTargets | null>(null);
  const [showTargets, setShowTargets] = useState(false);
  const [foodQuery, setFoodQuery] = useState("");
  const [foodChoices, setFoodChoices] = useState<Food[]>([]);
  const [pickedFood, setPickedFood] = useState<Food | null>(null);
  const [mealLabel, setMealLabel] = useState("Lunch");
  const [servings, setServings] = useState("1");
  const [mealNote, setMealNote] = useState("");
  const [newFood, setNewFood] = useState({ name: "", calories: "200", proteinG: "20", carbsG: "20", fatG: "8" });
  const [showNewFood, setShowNewFood] = useState(false);

  const refresh = useCallback(async () => {
    const d = await nutritionDay(date);
    setData(d);
    const t = await macroTargetsGet();
    setTargetsEdit(t);
  }, [date]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await refresh();
      } catch {
        if (!cancelled) setData(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [refresh]);

  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        const list = await foodsList(foodQuery.trim() || undefined);
        if (!cancelled) setFoodChoices(list);
      } catch {
        if (!cancelled) setFoodChoices([]);
      }
    }, 220);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [foodQuery]);

  useEffect(() => {
    if (focusPulse === 0) return;
    const name = pendingFoodName.trim();
    if (name) {
      setFoodQuery(name);
      setPickedFood(null);
      void (async () => {
        try {
          const list = await foodsList(name);
          const pick = list.find((f) => f.name === name) ?? list[0];
          if (pick) setPickedFood(pick);
        } catch {
          /* ignore */
        }
      })();
    }
    requestAnimationFrame(() => {
      document.getElementById("nutrition-panel")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      document.getElementById("nutrition-food-search")?.focus();
    });
  }, [focusPulse, pendingFoodName]);

  const onSaveTargets = async () => {
    if (!targetsEdit) return;
    await macroTargetsSet(targetsEdit);
    await refresh();
    setShowTargets(false);
  };

  const onAddMeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pickedFood) return;
    const s = parseFloat(servings);
    if (!(s > 0)) return;
    await mealAddItem(date, mealLabel, pickedFood.id, s, mealNote);
    setServings("1");
    setMealNote("");
    setPickedFood(null);
    setFoodQuery("");
    await refresh();
  };

  const onCreateFood = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newFood.name.trim();
    if (!name) return;
    const cal = parseFloat(newFood.calories);
    const p = parseFloat(newFood.proteinG);
    const c = parseFloat(newFood.carbsG);
    const f = parseFloat(newFood.fatG);
    if ([cal, p, c, f].some((x) => !Number.isFinite(x) || x < 0)) return;
    const created = await foodCreate(name, cal, p, c, f);
    setPickedFood(created);
    setFoodQuery(name);
    setShowNewFood(false);
    setNewFood({ name: "", calories: "200", proteinG: "20", carbsG: "20", fatG: "8" });
    await refresh();
  };

  if (!data || !targetsEdit) {
    return (
      <div className="panel nutrition-panel" id="nutrition-panel">
        <h2 className="panel__title">Nutrition</h2>
        <p className="muted">Loading…</p>
      </div>
    );
  }

  const { totals, targets, items } = data;

  return (
    <div className="panel nutrition-panel" id="nutrition-panel">
      <div className="panel__head panel__head--row">
        <h2 className="panel__title">Nutrition</h2>
        <button type="button" className="btn-text" onClick={() => setShowTargets((s) => !s)}>
          {showTargets ? "Done" : "Targets"}
        </button>
      </div>

      {showTargets && (
        <div className="targets-form">
          <p className="muted small">Daily targets (kcal and grams)</p>
          <div className="targets-grid">
            <label>
              Calories
              <input
                type="number"
                min={0}
                value={targetsEdit.calories}
                onChange={(e) =>
                  setTargetsEdit({ ...targetsEdit, calories: Number(e.target.value) })
                }
              />
            </label>
            <label>
              Protein (g)
              <input
                type="number"
                min={0}
                step={0.1}
                value={targetsEdit.proteinG}
                onChange={(e) =>
                  setTargetsEdit({ ...targetsEdit, proteinG: Number(e.target.value) })
                }
              />
            </label>
            <label>
              Carbs (g)
              <input
                type="number"
                min={0}
                step={0.1}
                value={targetsEdit.carbsG}
                onChange={(e) =>
                  setTargetsEdit({ ...targetsEdit, carbsG: Number(e.target.value) })
                }
              />
            </label>
            <label>
              Fat (g)
              <input
                type="number"
                min={0}
                step={0.1}
                value={targetsEdit.fatG}
                onChange={(e) =>
                  setTargetsEdit({ ...targetsEdit, fatG: Number(e.target.value) })
                }
              />
            </label>
          </div>
          <button type="button" className="btn-primary btn-small" onClick={onSaveTargets}>
            Save targets
          </button>
        </div>
      )}

      <div className="macro-bars">
        <MacroBar label="Calories" current={totals.calories} target={targets.calories} unit="kcal" />
        <MacroBar label="Protein" current={totals.proteinG} target={targets.proteinG} unit="g" />
        <MacroBar label="Carbs" current={totals.carbsG} target={targets.carbsG} unit="g" />
        <MacroBar label="Fat" current={totals.fatG} target={targets.fatG} unit="g" />
      </div>

      <form className="meal-add-form" onSubmit={onAddMeal}>
        <div className="meal-add-form__row">
          <label className="meal-add-form__field">
            <span className="small muted">Meal</span>
            <select value={mealLabel} onChange={(e) => setMealLabel(e.target.value)}>
              {MEALS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </label>
          <label className="meal-add-form__field">
            <span className="small muted">Servings</span>
            <input
              type="number"
              min={0.25}
              step={0.25}
              value={servings}
              onChange={(e) => setServings(e.target.value)}
            />
          </label>
        </div>
        <label className="meal-add-form__field meal-add-form__field--full">
          <span className="small muted">Search food</span>
          <input
            id="nutrition-food-search"
            type="text"
            placeholder="Type to search or pick below"
            value={foodQuery}
            onChange={(e) => {
              setFoodQuery(e.target.value);
              setPickedFood(null);
            }}
          />
        </label>
        {foodChoices.length > 0 && (
          <ul className="food-pick-list">
            {foodChoices.slice(0, 8).map((f) => (
              <li key={f.id}>
                <button
                  type="button"
                  className={pickedFood?.id === f.id ? "is-picked" : ""}
                  onClick={() => {
                    setPickedFood(f);
                    setFoodQuery(f.name);
                  }}
                >
                  <span className="food-pick-list__name">{f.name}</span>
                  <span className="food-pick-list__meta muted small">
                    {round1(f.calories)} kcal · P {round1(f.proteinG)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <label className="meal-add-form__field meal-add-form__field--full">
          <span className="small muted">Note (optional)</span>
          <input
            type="text"
            value={mealNote}
            onChange={(e) => setMealNote(e.target.value)}
            placeholder="e.g. with olive oil"
          />
        </label>
        <div className="meal-add-form__actions">
          <button type="submit" className="btn-primary" disabled={!pickedFood}>
            Log meal
          </button>
          <button type="button" className="btn-text" onClick={() => setShowNewFood((s) => !s)}>
            {showNewFood ? "Cancel new food" : "+ New food"}
          </button>
        </div>
      </form>

      {showNewFood && (
        <form className="new-food-form" onSubmit={onCreateFood}>
          <div className="new-food-grid">
            <input
              placeholder="Name"
              value={newFood.name}
              onChange={(e) => setNewFood({ ...newFood, name: e.target.value })}
              required
            />
            <input
              placeholder="kcal"
              type="number"
              min={0}
              value={newFood.calories}
              onChange={(e) => setNewFood({ ...newFood, calories: e.target.value })}
            />
            <input
              placeholder="P g"
              type="number"
              min={0}
              step={0.1}
              value={newFood.proteinG}
              onChange={(e) => setNewFood({ ...newFood, proteinG: e.target.value })}
            />
            <input
              placeholder="C g"
              type="number"
              min={0}
              step={0.1}
              value={newFood.carbsG}
              onChange={(e) => setNewFood({ ...newFood, carbsG: e.target.value })}
            />
            <input
              placeholder="F g"
              type="number"
              min={0}
              step={0.1}
              value={newFood.fatG}
              onChange={(e) => setNewFood({ ...newFood, fatG: e.target.value })}
            />
          </div>
          <button type="submit" className="btn-primary btn-small">
            Save food
          </button>
        </form>
      )}

      <ul className="meal-log-list">
        {items.length === 0 ? (
          <li className="muted small">No meals logged for this day.</li>
        ) : (
          items.map((row) => {
            const kcal = row.servings * row.food.calories;
            const p = row.servings * row.food.proteinG;
            return (
              <li key={row.id} className="meal-log-row">
                <div>
                  <strong>{row.mealLabel}</strong> · {row.food.name}
                  {row.servings !== 1 && (
                    <span className="muted small"> × {round1(row.servings)}</span>
                  )}
                  {row.note && <span className="muted small"> — {row.note}</span>}
                  <div className="small muted">
                    {round1(kcal)} kcal · P {round1(p)} g
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-icon"
                  aria-label="Remove meal"
                  onClick={async () => {
                    await mealDeleteItem(row.id);
                    await refresh();
                  }}
                >
                  ×
                </button>
              </li>
            );
          })
        )}
      </ul>
    </div>
  );
}

function MacroBar({
  label,
  current,
  target,
  unit,
}: {
  label: string;
  current: number;
  target: number;
  unit: string;
}) {
  const p = target > 0 ? Math.min(100, (current / target) * 100) : 0;
  return (
    <div className="macro-bar">
      <div className="macro-bar__top">
        <span>{label}</span>
        <span className="macro-bar__nums">
          {round1(current)} / {round1(target)} {unit}
        </span>
      </div>
      <div className="macro-bar__track">
        <div className="macro-bar__fill" style={{ width: `${p}%` }} />
      </div>
    </div>
  );
}
