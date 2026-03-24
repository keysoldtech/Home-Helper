import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import {
  foodCreate,
  foodLookupBarcode,
  foodsList,
  mealAddItem,
  mealDeleteItem,
  macroTargetsGet,
  macroTargetsSet,
  nutritionDay,
  quickMacroAdd,
  quickMacroDelete,
  type DayNutrition,
  type Food,
  type MacroTargets,
} from "../api";
import type { ToastTone } from "../toast";
import { useBarcodeWedgePreference, useKeyboardWedgeBarcode } from "../useKeyboardWedgeBarcode";
const BarcodeScanner = lazy(() =>
  import("./BarcodeScanner").then((m) => ({ default: m.BarcodeScanner })),
);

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
  onNotify?: (message: string, tone?: ToastTone) => void;
};

export function NutritionPanel({ date, focusPulse = 0, pendingFoodName = "", onNotify }: Props) {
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
  const [barcode, setBarcode] = useState("");
  const [barcodeBusy, setBarcodeBusy] = useState(false);
  const [barcodeGrams, setBarcodeGrams] = useState("100");
  const [barcodeHit, setBarcodeHit] = useState<Awaited<ReturnType<typeof foodLookupBarcode>> | null>(null);
  const [quickLabel, setQuickLabel] = useState("");
  const [quickCal, setQuickCal] = useState("");
  const [quickP, setQuickP] = useState("");
  const [quickC, setQuickC] = useState("");
  const [quickF, setQuickF] = useState("");
  const { wedgeEnabled, setWedge } = useBarcodeWedgePreference();
  const [barcodeCameraOpen, setBarcodeCameraOpen] = useState(false);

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

  const runBarcodeLookup = useCallback(
    async (rawCode: string) => {
      const code = rawCode.replace(/\D/g, "");
      if (code.length < 8) {
        onNotify?.("Need at least 8 digits (try again or type the code)", "error");
        return;
      }
      setBarcode(code);
      setBarcodeBusy(true);
      setBarcodeHit(null);
      try {
        const r = await foodLookupBarcode(code);
        setBarcodeHit(r);
        if (!r.found) {
          onNotify?.("No product found for this barcode (Open Food Facts)", "error");
        } else {
          onNotify?.(`Found: ${r.name}`, "success");
        }
      } catch (err) {
        onNotify?.(String(err), "error");
      } finally {
        setBarcodeBusy(false);
      }
    },
    [onNotify],
  );

  useKeyboardWedgeBarcode(runBarcodeLookup, wedgeEnabled && !barcodeCameraOpen);

  const onBarcodeLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    await runBarcodeLookup(barcode);
  };

  const onAddBarcodeToDay = async () => {
    if (!barcodeHit?.found) return;
    const g = parseFloat(barcodeGrams);
    if (!(g > 0)) {
      onNotify?.("Enter a positive weight in grams", "error");
      return;
    }
    const factor = g / 100;
    const name = `${barcodeHit.name} (${g}g)`;
    try {
      const food = await foodCreate(
        name,
        barcodeHit.caloriesPer100g,
        barcodeHit.proteinGPer100g,
        barcodeHit.carbsGPer100g,
        barcodeHit.fatGPer100g,
      );
      await mealAddItem(date, "Snack", food.id, factor, barcodeHit.source);
      setBarcode("");
      setBarcodeHit(null);
      await refresh();
      onNotify?.("Logged from barcode", "success");
    } catch (err) {
      onNotify?.(String(err), "error");
    }
  };

  const onQuickMacro = async (e: React.FormEvent) => {
    e.preventDefault();
    const cal = parseFloat(quickCal);
    const p = parseFloat(quickP);
    const c = parseFloat(quickC);
    const f = parseFloat(quickF);
    if ([cal, p, c, f].some((x) => !Number.isFinite(x) || x < 0)) {
      onNotify?.("Enter valid macro numbers", "error");
      return;
    }
    try {
      await quickMacroAdd(date, quickLabel.trim() || "Quick entry", cal, p, c, f);
      setQuickLabel("");
      setQuickCal("");
      setQuickP("");
      setQuickC("");
      setQuickF("");
      await refresh();
      onNotify?.("Quick macros added", "success");
    } catch (err) {
      onNotify?.(String(err), "error");
    }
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

  const { totals, targets, items, quickLogs } = data;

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

      <div className="nutrition-section">
        <h3 className="nutrition-section__title">Barcode (Open Food Facts)</h3>
        <p className="muted small nutrition-section__hint">
          Looks up packaged foods online (no AI). Requires internet. Data from the community database — verify when in doubt.
        </p>
        <label className="barcode-wedge-toggle">
          <input
            type="checkbox"
            checked={wedgeEnabled}
            onChange={(e) => setWedge(e.target.checked)}
          />
          <span className="small">Listen for USB keyboard scanner (rapid digits + Enter)</span>
        </label>
        <form className="barcode-form" onSubmit={onBarcodeLookup}>
          <input
            type="text"
            inputMode="numeric"
            placeholder="Barcode (EAN/UPC)"
            value={barcode}
            onChange={(e) => setBarcode(e.target.value.replace(/[^\d]/g, ""))}
            maxLength={14}
            aria-label="Product barcode"
          />
          <button type="submit" className="btn-primary btn-small" disabled={barcodeBusy}>
            {barcodeBusy ? "…" : "Look up"}
          </button>
        </form>
        <div className="barcode-scanner-row">
          <Suspense fallback={<span className="muted small">Loading scanner…</span>}>
            <BarcodeScanner
              onDetected={(code) => {
                void runBarcodeLookup(code);
              }}
              onError={(msg) => onNotify?.(msg, "error")}
              onOpenChange={setBarcodeCameraOpen}
            />
          </Suspense>
        </div>
        {barcodeHit?.found && (
          <div className="barcode-result">
            <p className="small">
              <strong>{barcodeHit.name}</strong>
            </p>
            <p className="muted small">
              Per 100g: {round1(barcodeHit.caloriesPer100g)} kcal · P {round1(barcodeHit.proteinGPer100g)} · C{" "}
              {round1(barcodeHit.carbsGPer100g)} · F {round1(barcodeHit.fatGPer100g)}
            </p>
            <label className="barcode-grams">
              <span className="small muted">Portion (g)</span>
              <input
                type="number"
                min={1}
                step={1}
                value={barcodeGrams}
                onChange={(e) => setBarcodeGrams(e.target.value)}
              />
            </label>
            <button type="button" className="btn-primary btn-small" onClick={onAddBarcodeToDay}>
              Log portion
            </button>
          </div>
        )}
      </div>

      <div className="nutrition-section">
        <h3 className="nutrition-section__title">Quick macro entry</h3>
        <p className="muted small nutrition-section__hint">Add totals for this day without creating a food item (e.g. restaurant meal).</p>
        <form className="quick-macro-form" onSubmit={onQuickMacro}>
          <input
            type="text"
            placeholder="Label (optional)"
            value={quickLabel}
            onChange={(e) => setQuickLabel(e.target.value)}
          />
          <input
            type="number"
            placeholder="kcal"
            min={0}
            value={quickCal}
            onChange={(e) => setQuickCal(e.target.value)}
            required
          />
          <input
            type="number"
            placeholder="P"
            min={0}
            step={0.1}
            value={quickP}
            onChange={(e) => setQuickP(e.target.value)}
            required
          />
          <input
            type="number"
            placeholder="C"
            min={0}
            step={0.1}
            value={quickC}
            onChange={(e) => setQuickC(e.target.value)}
            required
          />
          <input
            type="number"
            placeholder="F"
            min={0}
            step={0.1}
            value={quickF}
            onChange={(e) => setQuickF(e.target.value)}
            required
          />
          <button type="submit" className="btn-primary btn-small">
            Add
          </button>
        </form>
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

      {quickLogs.length > 0 && (
        <div className="quick-log-block">
          <h3 className="nutrition-section__title">Quick entries</h3>
          <ul className="meal-log-list">
            {quickLogs.map((row) => (
              <li key={row.id} className="meal-log-row">
                <div>
                  <strong>{row.label || "Quick entry"}</strong>
                  <div className="small muted">
                    {round1(row.calories)} kcal · P {round1(row.proteinG)} · C {round1(row.carbsG)} · F{" "}
                    {round1(row.fatG)}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-icon"
                  aria-label="Remove quick entry"
                  onClick={async () => {
                    await quickMacroDelete(row.id);
                    await refresh();
                  }}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <h3 className="nutrition-section__title">Meals</h3>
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
