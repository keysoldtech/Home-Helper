type Props = {
  /** First day of the month being viewed (time ignored). */
  displayMonth: Date;
  selected: string;
  onSelect: (isoDate: string) => void;
  onPrevMonth: () => void;
  onNextMonth: () => void;
};

export function parseIso(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function toIso(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function startOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

function daysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate();
}

const weekdayLabels = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

export function CalendarStrip({
  displayMonth,
  selected,
  onSelect,
  onPrevMonth,
  onNextMonth,
}: Props) {
  const first = startOfMonth(displayMonth);
  const year = first.getFullYear();
  const month = first.getMonth();
  const firstWeekday = (first.getDay() + 6) % 7;
  const totalDays = daysInMonth(year, month);
  const cells: (number | null)[] = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(null);
  for (let d = 1; d <= totalDays; d++) cells.push(d);

  const title = first.toLocaleString(undefined, { month: "long", year: "numeric" });

  return (
    <div className="widget calendar-widget">
      <div className="calendar-strip__toolbar">
        <button type="button" className="calendar-strip__nav" onClick={onPrevMonth} aria-label="Previous month">
          ‹
        </button>
        <span className="calendar-strip__title">{title}</span>
        <button type="button" className="calendar-strip__nav" onClick={onNextMonth} aria-label="Next month">
          ›
        </button>
      </div>
      <div className="calendar-strip__weekdays">
        {weekdayLabels.map((w) => (
          <span key={w} className="calendar-strip__wd">
            {w}
          </span>
        ))}
      </div>
      <div className="calendar-strip__grid">
        {cells.map((day, i) => {
          if (day === null) {
            return <span key={`e-${i}`} className="calendar-strip__cell calendar-strip__cell--empty" />;
          }
          const date = new Date(year, month, day);
          const iso = toIso(date);
          const isSelected = iso === selected;
          return (
            <button
              key={iso}
              type="button"
              className={`calendar-strip__cell calendar-strip__day${isSelected ? " is-selected" : ""}`}
              onClick={() => onSelect(iso)}
            >
              {day}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function addMonths(displayMonth: Date, delta: number): Date {
  const y = displayMonth.getFullYear();
  const m = displayMonth.getMonth();
  return new Date(y, m + delta, 1);
}
