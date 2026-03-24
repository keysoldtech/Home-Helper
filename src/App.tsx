import { useCallback, useEffect, useRef, useState } from "react";
import {
  habitCreate,
  habitDelete,
  habitsList,
  habitReorder,
  habitToggle,
  journalGet,
  journalSave,
  getToday,
  macroTargetsGet,
  macroTargetsSet,
  mainWidgetOrderGet,
  type Habit,
  type MainWidgetId,
} from "./api";
import { CalendarStrip, addMonths, parseIso } from "./components/CalendarStrip";
import { GlobalSearch } from "./components/GlobalSearch";
import { HabitChecklist } from "./components/HabitChecklist";
import { MainWorkspace } from "./components/MainWorkspace";
import { SettingsPanel } from "./components/SettingsPanel";
import { ThemePanel } from "./components/ThemePanel";
import { TdeeCalculator } from "./components/TdeeCalculator";
import { WelcomeModal, dismissWelcomePersist, shouldShowWelcome } from "./components/WelcomeModal";
import { useToast } from "./toast";
import "./App.css";

function startOfMonthFromIso(iso: string): Date {
  const d = parseIso(iso);
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

const DEFAULT_WIDGET_ORDER: MainWidgetId[] = ["journal", "nutrition", "training"];

function useDebouncedCallback<A extends unknown[]>(
  fn: (...args: A) => void,
  delay: number,
): (...args: A) => void {
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  return useCallback(
    (...args: A) => {
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        fnRef.current(...args);
        timerRef.current = null;
      }, delay);
    },
    [delay],
  );
}

function scrollToId(id: string) {
  requestAnimationFrame(() => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  });
}

function App() {
  const { show: showToast } = useToast();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  const [initialLoadDone, setInitialLoadDone] = useState(false);

  const [selectedDate, setSelectedDate] = useState<string>("");
  const [displayMonth, setDisplayMonth] = useState<Date>(() => new Date());
  const [journalBody, setJournalBody] = useState("");
  const [journalSavedAt, setJournalSavedAt] = useState<string | null>(null);
  const [habits, setHabits] = useState<Habit[]>([]);
  const [newHabitTitle, setNewHabitTitle] = useState("");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const [nutritionKey, setNutritionKey] = useState(0);
  const [workoutRefreshKey, setWorkoutRefreshKey] = useState(0);
  const [mainWidgetOrder, setMainWidgetOrder] = useState<MainWidgetId[]>(DEFAULT_WIDGET_ORDER);
  const [nutritionFocusPulse, setNutritionFocusPulse] = useState(0);
  const [pendingFoodName, setPendingFoodName] = useState("");
  const [workoutFocusPulse, setWorkoutFocusPulse] = useState(0);
  const [templatesRefreshKey, setTemplatesRefreshKey] = useState(0);
  const [shortcutLabel, setShortcutLabel] = useState("Ctrl");

  useEffect(() => {
    setShortcutLabel(/Mac|iPhone|iPod|iPad/i.test(navigator.userAgent) ? "⌘" : "Ctrl");
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const t = await getToday();
        if (!cancelled) {
          setSelectedDate(t);
          setDisplayMonth(startOfMonthFromIso(t));
        }
      } catch (e) {
        if (!cancelled) {
          setLoadError(String(e));
          showToast(`Could not load app data: ${e}`, "error");
        }
      } finally {
        if (!cancelled) setInitialLoadDone(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [showToast]);

  useEffect(() => {
    if (initialLoadDone && shouldShowWelcome()) {
      setWelcomeOpen(true);
    }
  }, [initialLoadDone]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const order = await mainWidgetOrderGet();
        if (!cancelled && order.length === 3) setMainWidgetOrder(order);
      } catch {
        /* keep default */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const persistJournal = useCallback(
    async (date: string, body: string) => {
      setSaveState("saving");
      try {
        const entry = await journalSave(date, body);
        setJournalSavedAt(entry.updatedAt);
        setSaveState("saved");
        setTimeout(() => setSaveState("idle"), 1500);
      } catch (e) {
        showToast(`Could not save journal: ${e}`, "error");
        setSaveState("idle");
      }
    },
    [showToast],
  );

  const debouncedSave = useDebouncedCallback(persistJournal, 500);

  useEffect(() => {
    if (!selectedDate) return;
    let cancelled = false;
    (async () => {
      try {
        const entry = await journalGet(selectedDate);
        if (cancelled) return;
        setJournalBody(entry?.body ?? "");
        setJournalSavedAt(entry?.updatedAt ?? null);
        const h = await habitsList(selectedDate);
        if (!cancelled) setHabits(h);
      } catch (e) {
        if (!cancelled) {
          showToast(`Could not load this day: ${e}`, "error");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedDate, showToast]);

  const onJournalChange = (value: string) => {
    setJournalBody(value);
    if (selectedDate) debouncedSave(selectedDate, value);
  };

  const onSelectDay = (iso: string) => {
    setSelectedDate(iso);
    setDisplayMonth(startOfMonthFromIso(iso));
  };

  const onPrevMonth = () => {
    setDisplayMonth((d) => addMonths(d, -1));
  };

  const onNextMonth = () => {
    setDisplayMonth((d) => addMonths(d, 1));
  };

  const onAddHabit = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newHabitTitle.trim();
    if (!title || !selectedDate) return;
    try {
      await habitCreate(title);
      setNewHabitTitle("");
      setHabits(await habitsList(selectedDate));
    } catch (err) {
      showToast(String(err), "error");
    }
  };

  const onReorder = async (orderedIds: number[]) => {
    if (!selectedDate) return;
    try {
      await habitReorder(orderedIds);
      setHabits(await habitsList(selectedDate));
    } catch (err) {
      showToast(String(err), "error");
    }
  };

  const onToggle = async (habitId: number, completed: boolean) => {
    if (!selectedDate) return;
    try {
      await habitToggle(habitId, selectedDate, completed);
      setHabits(await habitsList(selectedDate));
    } catch (err) {
      showToast(String(err), "error");
    }
  };

  const onDelete = async (habitId: number) => {
    if (!selectedDate) return;
    try {
      await habitDelete(habitId);
      setHabits(await habitsList(selectedDate));
    } catch (err) {
      showToast(String(err), "error");
    }
  };

  const goToJournalDay = (iso: string) => {
    setSelectedDate(iso);
    setDisplayMonth(startOfMonthFromIso(iso));
    scrollToId("journal-panel");
  };

  const goToWorkoutDay = (iso: string) => {
    setSelectedDate(iso);
    setDisplayMonth(startOfMonthFromIso(iso));
    setWorkoutRefreshKey((k) => k + 1);
    setWorkoutFocusPulse((p) => p + 1);
    scrollToId("training-panel");
  };

  const goToFoodSearch = (foodName: string) => {
    setPendingFoodName(foodName);
    setNutritionFocusPulse((p) => p + 1);
  };

  const onSearchError = useCallback(
    (msg: string) => {
      showToast(msg, "error");
    },
    [showToast],
  );

  const refreshAfterDataChange = useCallback(async () => {
    if (!selectedDate) return;
    try {
      const entry = await journalGet(selectedDate);
      setJournalBody(entry?.body ?? "");
      setJournalSavedAt(entry?.updatedAt ?? null);
      setHabits(await habitsList(selectedDate));
      const order = await mainWidgetOrderGet();
      if (order.length === 3) setMainWidgetOrder(order);
      setNutritionKey((k) => k + 1);
      setWorkoutRefreshKey((k) => k + 1);
      setTemplatesRefreshKey((k) => k + 1);
      showToast("Data restored from backup", "success");
    } catch (e) {
      showToast(String(e), "error");
    }
  }, [selectedDate, showToast]);

  const onWorkoutTemplateApplied = () => {
    setWorkoutRefreshKey((k) => k + 1);
    setWorkoutFocusPulse((p) => p + 1);
  };

  if (!selectedDate) {
    return (
      <div className="app-shell app-shell--splash">
        <div className="app-loading" role="status" aria-live="polite">
          <div className="app-loading__mark" aria-hidden />
          <p className="app-loading__title">Wellness Journal</p>
          <p className="muted app-loading__sub">{loadError ?? "Starting…"}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <WelcomeModal
        open={welcomeOpen}
        onDismiss={() => {
          dismissWelcomePersist();
          setWelcomeOpen(false);
        }}
      />
      <header className="app-header">
        <div className="app-header__lead">
          <h1 className="app-title">Wellness Journal</h1>
          <p className="app-subtitle">Local journal, habits, and health tools — all offline.</p>
          <GlobalSearch
            ref={searchInputRef}
            onSelectJournalDate={goToJournalDay}
            onSelectWorkoutDay={goToWorkoutDay}
            onSelectFood={(name) => goToFoodSearch(name)}
            onSearchError={onSearchError}
          />
          <p className="search-hint muted small">
            <kbd className="kbd">{shortcutLabel}</kbd>
            <kbd className="kbd">K</kbd> to focus search
          </p>
        </div>
        <div className="app-meta">
          <span className="muted">Selected day</span>{" "}
          <strong>
            {parseIso(selectedDate).toLocaleDateString(undefined, { weekday: "long", dateStyle: "medium" })}
          </strong>
        </div>
      </header>

      <div className="layout" id="main-content">
        <section className="layout__main">
          <MainWorkspace
            order={mainWidgetOrder}
            onOrderChange={setMainWidgetOrder}
            selectedDate={selectedDate}
            journalBody={journalBody}
            journalSavedAt={journalSavedAt}
            saveState={saveState}
            onJournalChange={onJournalChange}
            nutritionKey={nutritionKey}
            workoutRefreshKey={workoutRefreshKey}
            nutritionFocusPulse={nutritionFocusPulse}
            pendingFoodName={pendingFoodName}
            workoutFocusPulse={workoutFocusPulse}
            templatesRefreshKey={templatesRefreshKey}
            onWorkoutTemplateApplied={onWorkoutTemplateApplied}
            onNutritionNotify={(msg, tone) => showToast(msg, tone ?? "info")}
          />
        </section>

        <aside className="layout__widgets">
          <CalendarStrip
            displayMonth={displayMonth}
            selected={selectedDate}
            onSelect={onSelectDay}
            onPrevMonth={onPrevMonth}
            onNextMonth={onNextMonth}
          />
          <HabitChecklist
            date={selectedDate}
            habits={habits}
            onReorder={onReorder}
            onToggle={onToggle}
            onDelete={onDelete}
          />
          <form className="habit-add" onSubmit={onAddHabit}>
            <input
              type="text"
              placeholder="New habit (e.g. 10k steps)"
              value={newHabitTitle}
              onChange={(e) => setNewHabitTitle(e.target.value)}
              maxLength={120}
            />
            <button type="submit">Add</button>
          </form>
          <TdeeCalculator
            onApplyTdee={async (tdee) => {
              try {
                const cur = await macroTargetsGet();
                await macroTargetsSet({ ...cur, calories: tdee });
                setNutritionKey((k) => k + 1);
                showToast("Calorie target updated from TDEE", "success");
              } catch (e) {
                showToast(String(e), "error");
              }
            }}
          />
          <ThemePanel onError={(msg) => showToast(msg, "error")} />
          <SettingsPanel
            onDataRestored={refreshAfterDataChange}
            onNotify={(msg, tone) => showToast(msg, tone)}
          />
        </aside>
      </div>

      <footer className="app-footer muted">
        Data lives in a local SQLite file in your app data folder. No account required.
      </footer>
    </div>
  );
}

export default App;
