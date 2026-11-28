"use client";

export function maskHhmm(raw: string) {
  const digits = raw.replace(/\D/g, "").slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}:${digits.slice(2)}`;
}

export function isCompleteHhmm(value: string) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function addCalendarDay(isoDate: string) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

/** Jam keluar yang lebih kecil atau sama dengan jam masuk jatuh pada hari berikutnya. */
export function clockOutStamp(date: string, clockIn: string, clockOut: string) {
  const outDate = clockOut <= clockIn ? addCalendarDay(date) : date;
  return `${outDate}T${clockOut}:00+07:00`;
}

export function Time24Input({
  value,
  onChange,
  ariaLabel,
  className,
  required,
}: {
  value: string;
  onChange: (value: string) => void;
  ariaLabel?: string;
  className?: string;
  required?: boolean;
}) {
  return (
    <input
      type="text"
      inputMode="numeric"
      autoComplete="off"
      placeholder="HH:mm"
      pattern="([01][0-9]|2[0-3]):[0-5][0-9]"
      maxLength={5}
      aria-label={ariaLabel}
      required={required}
      className={className}
      value={value}
      onChange={(event) => onChange(maskHhmm(event.target.value))}
    />
  );
}
