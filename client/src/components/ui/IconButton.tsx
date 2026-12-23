import type { ButtonHTMLAttributes, ReactNode } from 'react';

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  'aria-label': string;
  active?: boolean;
  children: ReactNode;
}

export function IconButton({
  active = false,
  className = '',
  children,
  ...props
}: IconButtonProps) {
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center rounded-full p-2 transition-colors duration-150 disabled:opacity-40 disabled:pointer-events-none ${
        active
          ? 'text-accent hover:bg-card'
          : 'text-text-secondary hover:text-text-primary hover:bg-card/70'
      } ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
