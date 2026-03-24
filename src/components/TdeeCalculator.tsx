import { useMemo, useState } from "react";

/** Mifflin–St Jeor BMR; activity multipliers for TDEE. */
function computeTdee(
  sex: "male" | "female",
  age: number,
  weightKg: number,
  heightCm: number,
  activity: number,
): { bmr: number; tdee: number } {
  const s = sex === "male" ? 5 : -161;
  const bmr = 10 * weightKg + 6.25 * heightCm - 5 * age + s;
  return { bmr, tdee: Math.round(bmr * activity) };
}

const activityOptions: { value: number; label: string }[] = [
  { value: 1.2, label: "Sedentary" },
  { value: 1.375, label: "Light (1–3×/wk)" },
  { value: 1.55, label: "Moderate (3–5×/wk)" },
  { value: 1.725, label: "Active (6–7×/wk)" },
  { value: 1.9, label: "Very active / physical job" },
];

type Props = {
  /** When set, shows a button to copy TDEE into saved daily calorie target. */
  onApplyTdee?: (tdee: number) => void | Promise<void>;
};

export function TdeeCalculator({ onApplyTdee }: Props) {
  const [sex, setSex] = useState<"male" | "female">("female");
  const [age, setAge] = useState(30);
  const [weightKg, setWeightKg] = useState(70);
  const [heightCm, setHeightCm] = useState(170);
  const [activity, setActivity] = useState(1.55);

  const result = useMemo(
    () => computeTdee(sex, age, weightKg, heightCm, activity),
    [sex, age, weightKg, heightCm, activity],
  );

  return (
    <div className="widget calc-widget">
      <div className="widget__title">TDEE calculator</div>
      <p className="widget__hint">Estimates maintenance calories (Mifflin–St Jeor). Not medical advice.</p>
      <div className="calc-grid">
        <label className="calc-field">
          <span>Sex</span>
          <select value={sex} onChange={(e) => setSex(e.target.value as "male" | "female")}>
            <option value="female">Female</option>
            <option value="male">Male</option>
          </select>
        </label>
        <label className="calc-field">
          <span>Age</span>
          <input
            type="number"
            min={14}
            max={100}
            value={age}
            onChange={(e) => setAge(Number(e.target.value))}
          />
        </label>
        <label className="calc-field">
          <span>Weight (kg)</span>
          <input
            type="number"
            min={30}
            max={300}
            step={0.1}
            value={weightKg}
            onChange={(e) => setWeightKg(Number(e.target.value))}
          />
        </label>
        <label className="calc-field">
          <span>Height (cm)</span>
          <input
            type="number"
            min={120}
            max={230}
            value={heightCm}
            onChange={(e) => setHeightCm(Number(e.target.value))}
          />
        </label>
        <label className="calc-field calc-field--wide">
          <span>Activity</span>
          <select value={activity} onChange={(e) => setActivity(Number(e.target.value))}>
            {activityOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="calc-result">
        <div>
          <span className="muted">BMR</span> <strong>{Math.round(result.bmr)}</strong> kcal
        </div>
        <div>
          <span className="muted">TDEE</span> <strong>{result.tdee}</strong> kcal/day
        </div>
      </div>
      {onApplyTdee && (
        <button
          type="button"
          className="btn-text btn-small calc-apply"
          onClick={() => onApplyTdee(result.tdee)}
        >
          Use TDEE as calorie target
        </button>
      )}
    </div>
  );
}
