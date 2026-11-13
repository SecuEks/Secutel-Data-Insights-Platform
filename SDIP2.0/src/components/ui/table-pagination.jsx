import React from "react";
import { Button } from "@/components/ui/button";
import { TABLE_PAGE_SIZE } from "@/hooks/useTablePagination";

export default function TablePagination({
  totalItems,
  currentPage,
  pageCount,
  showAll,
  onPageChange,
  onShowAllChange,
}) {
  const firstItem = totalItems === 0 ? 0 : currentPage * TABLE_PAGE_SIZE + 1;
  const lastItem = showAll
    ? totalItems
    : Math.min((currentPage + 1) * TABLE_PAGE_SIZE, totalItems);
  const rangeLabel = showAll
    ? `Showing all ${totalItems.toLocaleString("en-ZA")}`
    : `Showing ${firstItem}–${lastItem} of ${totalItems.toLocaleString("en-ZA")} (${lastItem - firstItem + 1} of ${TABLE_PAGE_SIZE} per page)`;

  return (
    <div className="flex flex-col gap-2 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
      <span aria-live="polite">{rangeLabel}</span>
      {totalItems > TABLE_PAGE_SIZE && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs">{showAll ? "All rows" : `Page ${currentPage + 1} of ${pageCount}`}</span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => onShowAllChange(!showAll)}
          >
            {showAll ? "Paginate" : "Show all"}
          </Button>
          {!showAll && (
            <>
              <Button
                variant="outline"
                size="sm"
                disabled={currentPage === 0}
                onClick={() => onPageChange(currentPage - 1)}
              >
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={currentPage >= pageCount - 1}
                onClick={() => onPageChange(currentPage + 1)}
              >
                Next
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  );
}