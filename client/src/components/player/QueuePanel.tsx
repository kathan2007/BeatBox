import {
  closestCenter,
  DndContext,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { Track } from '@beatbox/shared';
import { GripVertical, Sparkles, Trash2, X } from 'lucide-react';
import { usePlayerStore } from '../../stores/player-store';
import { IconButton } from '../ui/IconButton';

function SortableQueueItem({
  track,
  index,
  isCurrent,
  onPlay,
  onRemove,
}: {
  track: Track;
  index: number;
  isCurrent: boolean;
  onPlay: () => void;
  onRemove: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({
    id: `${track.id}-${index}`,
  });

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`group flex items-center gap-2 p-2 rounded-lg transition-colors ${
        isCurrent ? 'bg-card border border-accent/40' : 'hover:bg-card/60'
      }`}
    >
      <button
        type="button"
        aria-label={`Reorder ${track.cleanTitle}`}
        className="text-text-secondary hover:text-text-primary cursor-grab active:cursor-grabbing p-1"
        {...attributes}
        {...listeners}
      >
        <GripVertical className="w-4 h-4" />
      </button>

      <button
        type="button"
        onClick={onPlay}
        className="flex items-center gap-2.5 flex-1 min-w-0 text-left"
      >
        <img
          src={track.thumbnail || '/icons/icon.svg'}
          alt={track.cleanTitle}
          className="w-9 h-9 rounded object-cover shrink-0"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <p
              className={`text-xs font-medium truncate ${
                isCurrent ? 'text-accent' : 'text-text-primary'
              }`}
            >
              {track.cleanTitle || track.title}
            </p>
            {track.isAuto && (
              <span className="px-1.5 py-0.5 rounded bg-accent/15 text-accent text-[10px] font-semibold shrink-0">
                Auto
              </span>
            )}
          </div>
          <p className="text-[11px] text-text-secondary truncate">{track.artist}</p>
        </div>
      </button>

      <IconButton
        aria-label={`Remove ${track.cleanTitle} from queue`}
        onClick={onRemove}
        className="p-1 opacity-70 group-hover:opacity-100"
      >
        <X className="w-3.5 h-3.5" />
      </IconButton>
    </div>
  );
}

export function QueuePanel() {
  const queue = usePlayerStore((s) => s.queue);
  const currentIndex = usePlayerStore((s) => s.currentIndex);
  const autoContinue = usePlayerStore((s) => s.autoContinue);
  const setAutoContinue = usePlayerStore((s) => s.setAutoContinue);
  const playTracks = usePlayerStore((s) => s.playTracks);
  const removeFromQueue = usePlayerStore((s) => s.removeFromQueue);
  const clearQueue = usePlayerStore((s) => s.clearQueue);
  const reorderQueue = usePlayerStore((s) => s.reorderQueue);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } })
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = queue.findIndex((t, i) => `${t.id}-${i}` === active.id);
    const newIndex = queue.findIndex((t, i) => `${t.id}-${i}` === over.id);
    if (oldIndex >= 0 && newIndex >= 0) {
      reorderQueue(oldIndex, newIndex);
    }
  };

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-4 py-3 border-b border-border">
        <h3 className="text-sm font-bold text-text-primary">Up Next ({queue.length})</h3>
        {queue.length > 0 && (
          <button
            type="button"
            onClick={clearQueue}
            className="text-xs text-text-secondary hover:text-danger flex items-center gap-1"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear
          </button>
        )}
      </div>

      <div className="px-4 py-2.5 border-b border-border/60 flex items-center justify-between">
        <span className="text-xs text-text-secondary flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-accent" />
          Auto-continue same mood
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={autoContinue}
          aria-label="Toggle auto-continue"
          onClick={() => setAutoContinue(!autoContinue)}
          className={`w-9 h-5 rounded-full transition-colors p-0.5 ${
            autoContinue ? 'bg-accent' : 'bg-border'
          }`}
        >
          <span
            className={`block w-4 h-4 rounded-full bg-white transition-transform ${
              autoContinue ? 'translate-x-4' : 'translate-x-0'
            }`}
          />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1 pb-56">
        {queue.length === 0 ? (
          <p className="text-xs text-text-secondary text-center py-8 px-4">
            Your queue is empty. Play any song or pick a Mood Mode!
          </p>
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <SortableContext
              items={queue.map((t, i) => `${t.id}-${i}`)}
              strategy={verticalListSortingStrategy}
            >
              {queue.map((track, idx) => (
                <SortableQueueItem
                  key={`${track.id}-${idx}`}
                  track={track}
                  index={idx}
                  isCurrent={idx === currentIndex}
                  onPlay={() => playTracks(queue, idx)}
                  onRemove={() => removeFromQueue(idx)}
                />
              ))}
            </SortableContext>
          </DndContext>
        )}
      </div>
    </div>
  );
}
