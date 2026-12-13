import { useEffect, useRef, useState } from "react";

/**
 * `value`, once it has stopped changing for `delay` ms. Compared by JSON, so a
 * fresh object with the same contents does not restart the timer.
 */
export function useDebouncedValue<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  const latest = useRef(value);
  const key = JSON.stringify(value);

  useEffect(() => {
    latest.current = value;
  }, [value]);

  useEffect(() => {
    const handle = setTimeout(() => setDebounced(latest.current), delay);
    return () => clearTimeout(handle);
  }, [key, delay]);

  return debounced;
}
