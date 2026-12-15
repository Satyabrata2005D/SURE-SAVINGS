"use client";

import { useRef } from "react";

interface SixDigitOtpInputProps {
  idPrefix: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  error?: boolean;
  success?: boolean;
}

/**
 * Accessible 6-box OTP entry supporting keyboard navigation, backspace, and full 6-digit paste.
 * Styled strictly in SURE SAVINGS off-white, deep olive, forest green, and sage tokens.
 */
export function SixDigitOtpInput({
  idPrefix,
  label,
  value,
  onChange,
  disabled = false,
  error = false,
  success = false,
}: SixDigitOtpInputProps) {
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length: 6 }, (_, idx) => value[idx] ?? "");

  function updateAt(index: number, nextChar: string) {
    const clean = nextChar.replace(/\D/g, "");
    if (!clean) {
      const next = [...digits];
      next[index] = "";
      onChange(next.join(""));
      return;
    }

    // Handle multi-digit paste or autofill into any box
    if (clean.length > 1) {
      const slice = clean.slice(0, 6);
      onChange(slice);
      const focusIdx = Math.min(5, slice.length - 1);
      inputRefs.current[focusIdx]?.focus();
      return;
    }

    const next = [...digits];
    next[index] = clean;
    onChange(next.join("").slice(0, 6));
    if (index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  }

  function handleKeyDown(index: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace") {
      if (digits[index]) {
        const next = [...digits];
        next[index] = "";
        onChange(next.join(""));
      } else if (index > 0) {
        const next = [...digits];
        next[index - 1] = "";
        onChange(next.join(""));
        inputRefs.current[index - 1]?.focus();
      }
      e.preventDefault();
    } else if (e.key === "ArrowLeft" && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === "ArrowRight" && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  }

  function handlePaste(e: React.ClipboardEvent<HTMLInputElement>) {
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    onChange(pasted);
    inputRefs.current[Math.min(5, pasted.length - 1)]?.focus();
  }

  const borderStyle = success
    ? "border-[#485735] bg-[#f2f9ef] text-[#292f21]"
    : error
      ? "border-red-400 bg-red-50/70 text-[#7a2323]"
      : "border-black/15 bg-white text-[#1e1e1c] focus:border-[#485735] focus:ring-2 focus:ring-[#485735]/20";

  return (
    <div role="group" aria-label={label} className="flex items-center gap-1.5 sm:gap-2">
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={(el) => {
            inputRefs.current[index] = el;
          }}
          id={`${idPrefix}-digit-${index + 1}`}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={index === 0 ? "one-time-code" : "off"}
          maxLength={6}
          disabled={disabled}
          value={digit}
          aria-label={`${label} digit ${index + 1} of 6`}
          onChange={(e) => updateAt(index, e.target.value)}
          onKeyDown={(e) => handleKeyDown(index, e)}
          onPaste={handlePaste}
          className={`h-10 w-9 sm:h-11 sm:w-10 rounded-xl border text-center font-mono text-sm font-semibold outline-none transition ${borderStyle} disabled:opacity-60`}
        />
      ))}
    </div>
  );
}
