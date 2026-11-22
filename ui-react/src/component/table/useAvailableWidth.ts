import { RefCallback, useCallback, useState } from 'react';

/**
 * Width a table's engine may spend, passed to XmTable as `widthOptions.parentWidth`.
 *
 * Put the ref on a plain BLOCK wrapper AROUND the hugging box (`width: min-content`, or
 * the inline-block `.xm-table-with-toolbar`), never on the hugging box itself — its width
 * comes FROM the table. With a virtual table that loop has no fixed point (the body is
 * overflow-clipped, so rc-table's measured width becomes the box's min-content) and the
 * pair creeps ~1px per frame.
 *
 * A definite parentWidth also enables XmTable's `applyFit` → `--xm-fit-width`, which is
 * what the hugging box then sizes itself from. `undefined` until the first measurement,
 * which runs before paint.
 */
export function useAvailableWidth<T extends HTMLElement = HTMLDivElement>(): readonly [RefCallback<T>, number | undefined] {
  const [width, setWidth] = useState<number>(undefined);

  const ref = useCallback<RefCallback<T>>(el => {
    if (!el) return;

    const measure = () => {
      const w = Math.round(el.offsetWidth);
      if (w > 0) setWidth(prev => (prev != null && Math.abs(prev - w) < RESIZE_THRESHOLD ? prev : w));
    };
    measure(); // ResizeObserver's own first callback lands after paint

    let timeoutId: ReturnType<typeof setTimeout>;
    const observer = new ResizeObserver(() => {
      clearTimeout(timeoutId);
      timeoutId = setTimeout(measure, MEASURE_DEBOUNCE_MS);
    });
    observer.observe(el);
    return () => { clearTimeout(timeoutId); observer.disconnect(); };
  }, []);

  return [ref, width] as const;
}

/** Smallest change (px) worth re-fitting for — re-fitting resizes the observed wrapper. */
const RESIZE_THRESHOLD = 8;

/** A gridstack tile resizes every frame and each read forces a layout, so coalesce them. */
const MEASURE_DEBOUNCE_MS = 50;
