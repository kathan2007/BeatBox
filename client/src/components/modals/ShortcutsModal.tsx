import { Modal } from '../ui/Modal';

const SHORTCUTS = [
  { key: 'Space', desc: 'Play / Pause' },
  { key: '← / →', desc: 'Seek backward / forward 5s' },
  { key: 'Shift + ← / →', desc: 'Previous / Next track' },
  { key: 'M', desc: 'Mute / Unmute' },
  { key: '?', desc: 'Show keyboard shortcuts' },
];

export function ShortcutsModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  return (
    <Modal open={open} onClose={onClose} title="Keyboard Shortcuts">
      <div className="space-y-2.5">
        {SHORTCUTS.map((s) => (
          <div
            key={s.key}
            className="flex items-center justify-between py-2 border-b border-border/60 last:border-0"
          >
            <span className="text-sm text-text-secondary">{s.desc}</span>
            <kbd className="px-2.5 py-1 rounded bg-card border border-border text-xs font-mono text-text-primary">
              {s.key}
            </kbd>
          </div>
        ))}
      </div>
    </Modal>
  );
}
