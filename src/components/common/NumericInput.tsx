import React, { useState, useEffect, useRef } from 'react';

export interface NumericInputProps {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  integer?: boolean;
  decimals?: number;
  allowEmptyDuringEdit?: boolean;
  fallbackValue?: number;
  commitOnValidInput?: boolean;
  className?: string;
  placeholder?: string;
  disabled?: boolean;
  ariaLabel?: string;
  id?: string;
  name?: string;
  title?: string;
}

function formatNumberDraft(value: number, integer?: boolean, decimals?: number): string {
  if (!Number.isFinite(value)) return '';
  if (integer) return String(Math.round(value));
  if (typeof decimals === 'number') {
    const rounded = Number(value.toFixed(decimals));
    return String(rounded);
  }
  return String(value);
}

/**
 * Centralized numeric text input that NEVER forces coercion or snaps back on keystroke.
 * Users can fully delete/clear the value, edit freely, type decimals (`.` or `,`),
 * copy/paste, undo, and commit cleanly on blur or Enter.
 */
export const NumericInput: React.FC<NumericInputProps> = ({
  value,
  onChange,
  min,
  max,
  integer = false,
  decimals,
  fallbackValue,
  commitOnValidInput = false,
  className = '',
  placeholder,
  disabled = false,
  ariaLabel,
  id,
  name,
  title,
}) => {
  const [draft, setDraft] = useState<string>(() => formatNumberDraft(value, integer, decimals));
  const [isFocused, setIsFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Sync external prop changes ONLY when the user is not actively typing in the field
  useEffect(() => {
    if (!isFocused) {
      setDraft(formatNumberDraft(value, integer, decimals));
    }
  }, [value, integer, decimals, isFocused]);

  const parseDraft = (raw: string): number | null => {
    const trimmed = raw.trim().replace(/\s+/g, '');
    if (trimmed === '' || trimmed === '-' || trimmed === '.' || trimmed === ',' || trimmed === '-.' || trimmed === '-,') {
      return null;
    }
    const normalized = trimmed.replace(',', '.');
    const parsed = integer ? Number(normalized) : parseFloat(normalized);
    if (!Number.isFinite(parsed)) return null;
    return parsed;
  };

  const clampAndNormalize = (num: number): number => {
    let next = integer ? Math.round(num) : num;
    if (typeof decimals === 'number' && !integer) {
      const factor = Math.pow(10, decimals);
      next = Math.round(next * factor) / factor;
    }
    if (typeof min === 'number' && next < min) next = min;
    if (typeof max === 'number' && next > max) next = max;
    return next;
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    // Allow empty string, optional leading minus (if min < 0 or min undefined), digits, and decimal separators
    const allowNegative = min === undefined || min < 0;
    const regex = integer
      ? allowNegative
        ? /^-?\d*$/
        : /^\d*$/
      : allowNegative
      ? /^-?\d*[.,]?\d*$/
      : /^\d*[.,]?\d*$/;

    if (!regex.test(raw)) {
      // Also allow paste with spaces/thousands separators if it parses to a valid number
      const cleaned = raw.replace(/\s+/g, '');
      if (cleaned !== '' && !regex.test(cleaned)) {
        return;
      }
      setDraft(cleaned);
    } else {
      setDraft(raw);
    }

    if (commitOnValidInput) {
      const parsed = parseDraft(raw);
      if (parsed !== null) {
        const withinRange =
          (min === undefined || parsed >= min) && (max === undefined || parsed <= max);
        if (withinRange) {
          const normalized = clampAndNormalize(parsed);
          if (normalized !== value) {
            onChange(normalized);
          }
        }
      }
    }
  };

  const commitValue = () => {
    const parsed = parseDraft(draft);
    if (parsed === null) {
      const safeFallback =
        typeof fallbackValue === 'number' && Number.isFinite(fallbackValue)
          ? clampAndNormalize(fallbackValue)
          : clampAndNormalize(value);
      setDraft(formatNumberDraft(safeFallback, integer, decimals));
      if (safeFallback !== value) {
        onChange(safeFallback);
      }
      return;
    }

    const normalized = clampAndNormalize(parsed);
    setDraft(formatNumberDraft(normalized, integer, decimals));
    if (normalized !== value) {
      onChange(normalized);
    }
  };

  return (
    <input
      ref={inputRef}
      id={id}
      name={name}
      type="text"
      inputMode={integer ? 'numeric' : 'decimal'}
      autoComplete="off"
      spellCheck={false}
      value={draft}
      disabled={disabled}
      placeholder={placeholder}
      aria-label={ariaLabel}
      title={title}
      onFocus={() => setIsFocused(true)}
      onChange={handleChange}
      onBlur={() => {
        setIsFocused(false);
        commitValue();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          commitValue();
          (e.currentTarget as HTMLInputElement).blur();
        } else if (e.key === 'Escape') {
          setDraft(formatNumberDraft(value, integer, decimals));
          (e.currentTarget as HTMLInputElement).blur();
        }
      }}
      className={className}
    />
  );
};
