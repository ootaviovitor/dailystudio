import React from 'react';

export interface SegmentedOption<T extends string | number> {
  value: T;
  label: React.ReactNode;
  ariaLabel?: string;
  title?: string;
  disabled?: boolean;
}

interface SegmentedControlProps<T extends string | number> {
  value: T;
  options: readonly SegmentedOption<T>[];
  onChange: (value: T) => void;
  ariaLabel?: string;
  size?: 'sm' | 'md';
  roleMode?: 'tablist' | 'group';
}

export function SegmentedControl<T extends string | number>({
  value,
  options,
  onChange,
  ariaLabel,
  size = 'md',
  roleMode = 'group',
}: SegmentedControlProps<T>) {
  const activeIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value)
  );
  const count = options.length;

  return (
    <div
      role={roleMode === 'tablist' ? 'tablist' : 'group'}
      aria-label={ariaLabel}
      className="relative grid rounded-lg bg-[#0D0D0F] p-1 select-none"
      style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}
    >
      {/* Sliding active thumb */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-1 left-1 rounded-md bg-[#222226] shadow-[0_1px_2px_rgba(0,0,0,0.45)] transition-transform duration-200 studio-ease motion-reduce:transition-none"
        style={{
          width: `calc((100% - 8px) / ${count})`,
          transform: `translateX(${activeIndex * 100}%)`,
        }}
      />

      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={String(option.value)}
            type="button"
            disabled={option.disabled}
            role={roleMode === 'tablist' ? 'tab' : undefined}
            aria-selected={roleMode === 'tablist' ? active : undefined}
            aria-pressed={roleMode === 'group' ? active : undefined}
            aria-label={option.ariaLabel}
            title={option.title}
            onClick={() => {
              if (!option.disabled) onChange(option.value);
            }}
            className={`relative z-10 flex items-center justify-center rounded-md font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[#E4E4E7] ${
              size === 'sm' ? 'h-7 text-[10px]' : 'py-1.5 text-[11px]'
            } ${
              option.disabled
                ? 'text-[#52525B] opacity-50 cursor-not-allowed'
                : active
                  ? 'text-[#F4F4F5] cursor-pointer'
                  : 'text-[#8E8E93] hover:text-[#E4E4E7] cursor-pointer'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
