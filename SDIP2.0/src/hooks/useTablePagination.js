import { useEffect, useMemo, useState } from "react";

export const TABLE_PAGE_SIZE = 20;

export default function useTablePagination(items) {
  const [page, setPage] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const pageCount = Math.max(1, Math.ceil(items.length / TABLE_PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);

  useEffect(() => {
    setPage(0);
  }, [items]);

  const visibleItems = useMemo(() => {
    if (showAll) return items;
    const start = currentPage * TABLE_PAGE_SIZE;
    return items.slice(start, start + TABLE_PAGE_SIZE);
  }, [items, showAll, currentPage]);

  const setShowAllMode = (value) => {
    setShowAll(value);
    setPage(0);
  };

  return {
    visibleItems,
    currentPage,
    pageCount,
    showAll,
    setPage,
    setShowAll: setShowAllMode,
  };
}