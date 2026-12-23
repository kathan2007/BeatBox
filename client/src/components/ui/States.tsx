import { AlertCircle, Music2, RotateCcw } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from './Button';

interface EmptyStateProps {
  title: string;
  description?: string;
  icon?: ReactNode;
  action?: ReactNode;
}

export function EmptyState({ title, description, icon, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-12 px-4 rounded-card bg-elevated/50 border border-border/60">
      <div className="w-12 h-12 rounded-full bg-card flex items-center justify-center text-text-secondary mb-3">
        {icon ?? <Music2 className="w-6 h-6" />}
      </div>
      <h3 className="text-base font-semibold text-text-primary">{title}</h3>
      {description && (
        <p className="text-sm text-text-secondary mt-1 max-w-md">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

interface ErrorStateProps {
  message?: string;
  onRetry?: () => void;
}

export function ErrorState({
  message = 'Something went wrong while loading this content.',
  onRetry,
}: ErrorStateProps) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-10 px-4 rounded-card bg-elevated/50 border border-danger/30">
      <AlertCircle className="w-8 h-8 text-danger mb-2" />
      <p className="text-sm text-text-primary font-medium">{message}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry} className="mt-4">
          <RotateCcw className="w-4 h-4" />
          Retry
        </Button>
      )}
    </div>
  );
}
