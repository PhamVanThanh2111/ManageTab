interface ToggleSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  size?: 'sm' | 'md';
  ariaLabel?: string;
}

/**
 * Công tắc bật/tắt chuẩn dùng chung cho tất cả các công cụ.
 */
export function ToggleSwitch({
  checked,
  onChange,
  disabled = false,
  size = 'md',
  ariaLabel,
}: ToggleSwitchProps) {
  const trackClass = size === 'sm' ? 'h-5 w-9' : 'h-6 w-11';
  const thumbClass =
    size === 'sm'
      ? 'h-4 w-4 peer-checked:translate-x-4'
      : 'h-5 w-5 peer-checked:translate-x-5';

  return (
    <span className="relative inline-flex shrink-0 items-center">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={(e) => onChange(e.target.checked)}
        className="peer sr-only"
      />
      <span
        className={`${trackClass} rounded-full bg-slate-300 transition peer-checked:bg-indigo-600 peer-focus-visible:ring-2 peer-focus-visible:ring-indigo-500 peer-focus-visible:ring-offset-2 peer-disabled:opacity-50 dark:bg-slate-700 dark:peer-focus-visible:ring-offset-slate-900`}
      />
      <span
        className={`absolute left-0.5 ${thumbClass} rounded-full bg-white shadow-xs transition`}
      />
    </span>
  );
}
