import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { mainWidgetOrderSet, type MainWidgetId } from "../api";
import type { ToastTone } from "../toast";
import { NutritionPanel } from "./NutritionPanel";
import { WorkoutPanel } from "./WorkoutPanel";
import { WorkoutTemplatesPanel } from "./WorkoutTemplatesPanel";

type Props = {
  order: MainWidgetId[];
  onOrderChange: (next: MainWidgetId[]) => void;
  selectedDate: string;
  journalBody: string;
  journalSavedAt: string | null;
  saveState: "idle" | "saving" | "saved";
  onJournalChange: (value: string) => void;
  nutritionKey: number;
  workoutRefreshKey: number;
  nutritionFocusPulse: number;
  pendingFoodName: string;
  workoutFocusPulse: number;
  templatesRefreshKey: number;
  onWorkoutTemplateApplied: () => void;
  onNutritionNotify?: (message: string, tone?: ToastTone) => void;
};

function SortableSection({
  id,
  children,
}: {
  id: MainWidgetId;
  children: React.ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
  });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };
  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`main-widget${isDragging ? " main-widget--dragging" : ""}`}
    >
      <button
        type="button"
        className="main-widget__handle"
        aria-label="Drag to reorder section"
        {...attributes}
        {...listeners}
      >
        ⋮⋮
      </button>
      <div className="main-widget__body">{children}</div>
    </div>
  );
}

export function MainWorkspace({
  order,
  onOrderChange,
  selectedDate,
  journalBody,
  journalSavedAt,
  saveState,
  onJournalChange,
  nutritionKey,
  workoutRefreshKey,
  nutritionFocusPulse,
  pendingFoodName,
  workoutFocusPulse,
  templatesRefreshKey,
  onWorkoutTemplateApplied,
  onNutritionNotify,
}: Props) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  async function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = order.indexOf(active.id as MainWidgetId);
    const newIndex = order.indexOf(over.id as MainWidgetId);
    if (oldIndex < 0 || newIndex < 0) return;
    const prev = [...order];
    const next = arrayMove(order, oldIndex, newIndex);
    onOrderChange(next);
    try {
      await mainWidgetOrderSet(next);
    } catch {
      onOrderChange(prev);
    }
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <SortableContext items={order} strategy={verticalListSortingStrategy}>
        <div className="stack-main">
          {order.map((wid) => (
            <SortableSection key={wid} id={wid}>
              {wid === "journal" && (
                <div className="panel journal-panel" id="journal-panel">
                  <div className="panel__head">
                    <h2>Daily journal</h2>
                    <span className="save-pill" data-state={saveState}>
                      {saveState === "saving" && "Saving…"}
                      {saveState === "saved" && "Saved"}
                      {saveState === "idle" &&
                        journalSavedAt &&
                        `Updated ${new Date(journalSavedAt).toLocaleTimeString()}`}
                      {saveState === "idle" && !journalSavedAt && "Draft"}
                    </span>
                  </div>
                  <textarea
                    className="journal-input"
                    placeholder="Reflect on sleep, stress, meals, movement, wins…"
                    value={journalBody}
                    onChange={(e) => onJournalChange(e.target.value)}
                    rows={10}
                    spellCheck
                  />
                </div>
              )}
              {wid === "nutrition" && (
                <NutritionPanel
                  key={`${selectedDate}-${nutritionKey}`}
                  date={selectedDate}
                  focusPulse={nutritionFocusPulse}
                  pendingFoodName={pendingFoodName}
                  onNotify={onNutritionNotify}
                />
              )}
              {wid === "training" && (
                <>
                  <WorkoutPanel
                    key={`${selectedDate}-${workoutRefreshKey}`}
                    date={selectedDate}
                    focusPulse={workoutFocusPulse}
                  />
                  <WorkoutTemplatesPanel
                    key={templatesRefreshKey}
                    selectedDate={selectedDate}
                    onApplied={onWorkoutTemplateApplied}
                  />
                </>
              )}
            </SortableSection>
          ))}
        </div>
      </SortableContext>
    </DndContext>
  );
}
