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
import { useMemo } from "react";
import type { Habit } from "../api";

type Props = {
  date: string;
  habits: Habit[];
  onReorder: (orderedIds: number[]) => void;
  onToggle: (habitId: number, completed: boolean) => void;
  onDelete: (habitId: number) => void;
};

function SortableRow({
  habit,
  onToggle,
  onDelete,
}: {
  habit: Habit;
  onToggle: (id: number, done: boolean) => void;
  onDelete: (id: number) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: habit.id,
  });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`habit-row${isDragging ? " habit-row--dragging" : ""}`}
    >
      <button
        type="button"
        className="habit-row__handle"
        aria-label="Drag to reorder"
        {...attributes}
        {...listeners}
      >
        ⋮⋮
      </button>
      <label className="habit-row__label">
        <input
          type="checkbox"
          checked={habit.completed}
          onChange={(e) => onToggle(habit.id, e.target.checked)}
        />
        <span className={habit.completed ? "is-done" : undefined}>{habit.title}</span>
      </label>
      <button
        type="button"
        className="habit-row__delete"
        aria-label={`Remove ${habit.title}`}
        onClick={() => onDelete(habit.id)}
      >
        ×
      </button>
    </div>
  );
}

export function HabitChecklist({ date, habits, onReorder, onToggle, onDelete }: Props) {
  const ids = useMemo(() => habits.map((h) => h.id), [habits]);

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = habits.findIndex((h) => h.id === active.id);
    const newIndex = habits.findIndex((h) => h.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    const next = arrayMove(habits, oldIndex, newIndex);
    onReorder(next.map((h) => h.id));
  }

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  return (
    <div className="widget habit-widget">
      <div className="widget__title">Today&apos;s habits</div>
      <p className="widget__hint">Drag the handle to reorder. Checked state is saved for {date}.</p>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          <div className="habit-list">
            {habits.length === 0 ? (
              <p className="muted">No habits yet — add one below.</p>
            ) : (
              habits.map((h) => (
                <SortableRow key={h.id} habit={h} onToggle={onToggle} onDelete={onDelete} />
              ))
            )}
          </div>
        </SortableContext>
      </DndContext>
    </div>
  );
}
