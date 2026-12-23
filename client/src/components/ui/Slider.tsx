interface SliderProps {
  value: number;
  max: number;
  onChange: (value: number) => void;
  'aria-label': string;
  className?: string;
}

export function Slider({
  value,
  max,
  onChange,
  'aria-label': ariaLabel,
  className = '',
}: SliderProps) {
  const safeMax = max > 0 ? max : 100;
  const pct = Math.max(0, Math.min(100, (value / safeMax) * 100));

  return (
    <input
      type="range"
      min={0}
      max={safeMax}
      step="any"
      value={Math.min(value, safeMax)}
      aria-label={ariaLabel}
      onChange={(e) => onChange(Number(e.target.value))}
      style={{
        background: `linear-gradient(to right, var(--accent) ${pct}%, #2A2A36 ${pct}%)`,
      }}
      className={`h-1.5 w-full appearance-none rounded-full cursor-pointer accent-accent [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-text-primary ${className}`}
    />
  );
}
