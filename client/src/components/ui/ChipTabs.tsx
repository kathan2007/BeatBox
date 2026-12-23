import type { ReactNode } from 'react';

interface ChipProps {
  label: string;
  selected?: boolean;
  onClick?: () => void;
}

export function Chip({ label, selected = false, onClick }: ChipProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`px-3.5 py-1.5 rounded-pill text-xs font-medium transition-colors duration-150 ${
        selected
          ? 'bg-accent text-black'
          : 'bg-card text-text-secondary hover:text-text-primary border border-border'
      }`}
    >
      {label}
    </button>
  );
}

interface TabItem<T extends string> {
  id: T;
  label: string;
}

interface TabsProps<T extends string> {
  tabs: TabItem<T>[];
  active: T;
  onChange: (id: T) => void;
}

export function Tabs<T extends string>({ tabs, active, onChange }: TabsProps<T>) {
  return (
    <div className="flex items-center gap-2 border-b border-border pb-2" role="tablist">
      {tabs.map((tab) => {
        const isActive = tab.id === active;
        return (
          <button
            key={tab.id}
            role="tab"
            aria-selected={isActive}
            type="button"
            onClick={() => onChange(tab.id)}
            className={`px-4 py-1.5 rounded-pill text-sm font-medium transition-colors duration-150 ${
              isActive
                ? 'bg-text-primary text-base'
                : 'text-text-secondary hover:text-text-primary hover:bg-card'
            }`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}

interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}

export function SectionHeader({ title, subtitle, action }: SectionHeaderProps) {
  return (
    <div className="flex items-end justify-between gap-4 mb-3">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-text-primary">{title}</h2>
        {subtitle && <p className="text-xs text-text-secondary mt-0.5">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}
