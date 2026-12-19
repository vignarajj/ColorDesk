import { useState } from "react";

const PAGE_SIZE = 50;

// Page the rendered rows only. Token exports use the complete search result.
export function useHistoryPage<T>(items: T[]) {
  const [page, setPage] = useState(0);
  const pages = Math.ceil(items.length / PAGE_SIZE);
  const current = Math.max(0, Math.min(page, pages - 1));
  const start = current * PAGE_SIZE;
  const controls = pages > 1 ? (
    <nav aria-label="Saved items" className="flex items-center justify-between text-xs">
      <button type="button" disabled={!current} className="p-1 disabled:opacity-40"
        onClick={() => setPage(current - 1)}>Previous</button>
      <span aria-live="polite">Page {current + 1} of {pages}</span>
      <button type="button" disabled={current + 1 >= pages} className="p-1 disabled:opacity-40"
        onClick={() => setPage(current + 1)}>Next</button>
    </nav>
  ) : null;
  return { rows: items.slice(start, start + PAGE_SIZE), controls, current, reset: () => setPage(0) };
}
