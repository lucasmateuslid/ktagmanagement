"use client";

import React, { useState, useMemo } from "react";
import { ChevronUp, ChevronDown, Search, Filter, Inbox, X } from "lucide-react";
import { cn } from "../../lib/utils";

export type DataTableColumn<T> = {
  key: keyof T;
  header: string;
  sortable?: boolean;
  filterable?: boolean;
  render?: (value: any, row: T) => React.ReactNode;
  width?: string;
};

export type DataTableProps<T> = {
  data: T[];
  columns: DataTableColumn<T>[];
  className?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  itemsPerPage?: number;
  showPagination?: boolean;
  striped?: boolean;
  hoverable?: boolean;
  bordered?: boolean;
  compact?: boolean;
  loading?: boolean;
  emptyMessage?: string;
  onRowClick?: (row: T, index: number) => void;
};

export function DataTable<T extends Record<string, any>>({
  data,
  columns,
  className,
  searchable = true,
  searchPlaceholder = "Search...",
  itemsPerPage = 10,
  showPagination = true,
  striped = false,
  hoverable = true,
  bordered = true,
  compact = false,
  loading = false,
  emptyMessage = "No data available",
  onRowClick,
}: DataTableProps<T>) {
  const [search, setSearch] = useState("");
  const [sortConfig, setSortConfig] = useState<{
    key: keyof T | null;
    direction: "asc" | "desc";
  }>({ key: null, direction: "asc" });
  const [currentPage, setCurrentPage] = useState(1);
  const [columnFilters, setColumnFilters] = useState<Record<string, string>>(
    {},
  );

  // Filter data based on search and column filters
  const filteredData = useMemo(() => {
    let filtered = [...data];

    // Global search
    if (search) {
      filtered = filtered.filter((row) =>
        columns.some((column) => {
          const value = row[column.key];
          return value?.toString().toLowerCase().includes(search.toLowerCase());
        }),
      );
    }

    // Column filters
    Object.entries(columnFilters).forEach(([key, value]) => {
      if (value) {
        filtered = filtered.filter((row) => {
          const rowValue = row[key as keyof T];
          return rowValue
            ?.toString()
            .toLowerCase()
            .includes(value.toLowerCase());
        });
      }
    });

    return filtered;
  }, [data, search, columnFilters, columns]);

  // Sort data
  const sortedData = useMemo(() => {
    if (!sortConfig.key) return filteredData;

    return [...filteredData].sort((a, b) => {
      const aValue = a[sortConfig.key!];
      const bValue = b[sortConfig.key!];

      if (aValue < bValue) {
        return sortConfig.direction === "asc" ? -1 : 1;
      }
      if (aValue > bValue) {
        return sortConfig.direction === "asc" ? 1 : -1;
      }
      return 0;
    });
  }, [filteredData, sortConfig]);

  // Pagination
  const paginatedData = useMemo(() => {
    if (!showPagination) return sortedData;

    const startIndex = (currentPage - 1) * itemsPerPage;
    return sortedData.slice(startIndex, startIndex + itemsPerPage);
  }, [sortedData, currentPage, itemsPerPage, showPagination]);

  const totalPages = Math.ceil(sortedData.length / itemsPerPage);

  const handleSort = (key: keyof T) => {
    setSortConfig((current) => ({
      key,
      direction:
        current.key === key && current.direction === "asc" ? "desc" : "asc",
    }));
  };

  const handleColumnFilter = (key: string, value: string) => {
    setColumnFilters((prev) => ({
      ...prev,
      [key]: value,
    }));
    setCurrentPage(1);
  };

  const clearColumnFilter = (key: string) => {
    setColumnFilters((prev) => {
      const newFilters = { ...prev };
      delete newFilters[key];
      return newFilters;
    });
  };
  if (loading) {
    return (
      <div className={cn("w-full rounded-2xl border border-line bg-surface", className)} aria-busy="true">
        <div className="animate-pulse p-6">
          {/* Search skeleton */}
          {searchable && <div className="mb-6 h-11 rounded-xl bg-surface-2" />}
          {/* Table skeleton */}
          <div className="overflow-hidden rounded-xl border border-line">
            <div className="h-14 bg-surface-2" />
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-14 border-t border-line bg-surface" />
            ))}
          </div>
          {/* Pagination skeleton */}
          <div className="mt-6 flex items-center justify-between">
            <div className="h-4 w-48 rounded bg-surface-2" />
            <div className="flex gap-2">
              <div className="h-10 w-20 rounded-md bg-surface-2" />
              <div className="h-10 w-10 rounded-md bg-surface-2" />
              <div className="h-10 w-10 rounded-md bg-surface-2" />
              <div className="h-10 w-16 rounded-md bg-surface-2" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  const pageButton =
    "inline-flex h-10 items-center justify-center rounded-md border border-line bg-surface-2 px-4 text-sm font-medium text-fg-1 transition-colors duration-quick hover:border-line-strong disabled:cursor-not-allowed disabled:opacity-50";

  return (
    <div
      className={cn(
        "w-full overflow-hidden rounded-2xl bg-surface shadow-sm",
        bordered && "border border-line",
        className,
      )}
    >
      {/* Search and Filters */}
      {searchable && (
        <div className="flex flex-col items-start gap-4 border-b border-line p-4 sm:flex-row sm:items-center lg:px-6 lg:py-4">
          <div className="relative w-full sm:w-auto sm:max-w-sm sm:flex-1">
            <Search aria-hidden className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-3" />
            <input
              type="text"
              aria-label={searchPlaceholder}
              placeholder={searchPlaceholder}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setCurrentPage(1);
              }}
              className="h-10 w-full rounded-md border border-line bg-surface-2 pl-10 pr-4 text-sm text-fg-1 outline-none transition-[border-color,box-shadow] duration-quick placeholder:text-fg-3 focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-primary-500/30"
            />
          </div>
        </div>
      )}
      {/* Table */}
      <div className="overflow-x-auto">
        <div className="inline-block min-w-full align-middle">
          <table className="w-full min-w-full">
            <thead>
              <tr>
                {columns.map((column) => {
                  const isSorted = sortConfig.key === column.key;
                  return (
                    <th
                      key={String(column.key)}
                      scope="col"
                      aria-sort={column.sortable ? (isSorted ? (sortConfig.direction === "asc" ? "ascending" : "descending") : "none") : undefined}
                      className={cn(
                        "bg-surface-2 text-left text-caption font-medium text-fg-2",
                        compact ? "px-4 py-3" : "px-6 py-4",
                      )}
                      style={column.width ? { width: column.width } : undefined}
                    >
                      <div className="flex items-center justify-between gap-2">
                        {column.sortable ? (
                          <button
                            type="button"
                            onClick={() => handleSort(column.key)}
                            className="-mx-2 inline-flex min-h-10 items-center gap-2 rounded-md px-2 text-left transition-colors duration-quick hover:text-fg-1"
                          >
                            <span>{column.header}</span>
                            <span aria-hidden className="flex flex-col">
                              <ChevronUp className={cn("h-3 w-3", isSorted && sortConfig.direction === "asc" ? "text-accent" : "text-fg-3")} />
                              <ChevronDown className={cn("-mt-1 h-3 w-3", isSorted && sortConfig.direction === "desc" ? "text-accent" : "text-fg-3")} />
                            </span>
                          </button>
                        ) : (
                          <span>{column.header}</span>
                        )}
                        {column.filterable && <Filter aria-hidden className="h-3 w-3 text-fg-3" />}
                      </div>
                      {/* Column Filter */}
                      {column.filterable && (
                        <div className="relative mt-3">
                          <input
                            type="text"
                            aria-label={`Filtrar ${column.header}`}
                            placeholder="Filtro..."
                            value={columnFilters[String(column.key)] || ""}
                            onChange={(e) => handleColumnFilter(String(column.key), e.target.value)}
                            className="h-10 w-full rounded-md border border-line bg-surface px-3 pr-9 text-sm font-normal text-fg-1 outline-none transition-[border-color,box-shadow] duration-quick placeholder:text-fg-3 focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-primary-500/30"
                          />
                          {columnFilters[String(column.key)] && (
                            <button
                              type="button"
                              aria-label={`Limpar filtro de ${column.header}`}
                              onClick={() => clearColumnFilter(String(column.key))}
                              className="absolute right-0 top-1/2 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-md text-fg-3 transition-colors duration-quick hover:text-fg-1"
                            >
                              <X aria-hidden className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {paginatedData.length === 0 ? (
                <tr>
                  <td
                    colSpan={columns.length}
                    className={cn("text-center text-fg-2", compact ? "px-4 py-12" : "px-6 py-16")}
                  >
                    <div className="flex flex-col items-center gap-2">
                      <Inbox aria-hidden size={32} className="text-fg-3" />
                      <div className="text-sm font-medium">{emptyMessage}</div>
                    </div>
                  </td>
                </tr>
              ) : (
                paginatedData.map((row, index) => (
                  <tr
                    key={index}
                    tabIndex={onRowClick ? 0 : undefined}
                    onKeyDown={onRowClick ? (e) => {
                      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onRowClick(row, index); }
                    } : undefined}
                    className={cn(
                      "transition-colors duration-quick",
                      striped && index % 2 === 0 && "bg-surface-2/60",
                      hoverable && "hover:bg-surface-2",
                      onRowClick && "cursor-pointer",
                    )}
                    onClick={() => onRowClick?.(row, index)}
                  >
                    {columns.map((column) => (
                      <td
                        key={String(column.key)}
                        className={cn("text-sm text-fg-1", compact ? "px-4 py-3" : "px-6 py-4")}
                      >
                        {column.render
                          ? column.render(row[column.key], row)
                          : String(row[column.key] ?? "")}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      {/* Pagination */}
      {showPagination && totalPages > 1 && (
        <div className="flex flex-col items-center justify-between gap-4 border-t border-line p-4 sm:flex-row lg:px-6 lg:py-4">
          <div className="order-2 text-caption text-fg-2 sm:order-1">
            Mostrando {(currentPage - 1) * itemsPerPage + 1} a{" "}
            {Math.min(currentPage * itemsPerPage, sortedData.length)} de{" "}
            {sortedData.length} resultados
          </div>
          <nav aria-label="Paginação" className="order-1 flex items-center gap-2 sm:order-2">
            <button
              type="button"
              onClick={() => setCurrentPage((prev) => Math.max(prev - 1, 1))}
              disabled={currentPage === 1}
              className={pageButton}
            >
              Anterior
            </button>
            <div className="hidden items-center gap-1 sm:flex">
              {Array.from({ length: Math.min(totalPages, 5) }).map((_, i) => {
                const pageNumber =
                  currentPage <= 3
                    ? i + 1
                    : currentPage >= totalPages - 2
                      ? totalPages - 4 + i
                      : currentPage - 2 + i;

                if (pageNumber < 1 || pageNumber > totalPages) return null;

                return (
                  <button
                    key={pageNumber}
                    type="button"
                    aria-label={`Página ${pageNumber}`}
                    aria-current={currentPage === pageNumber ? "page" : undefined}
                    onClick={() => setCurrentPage(pageNumber)}
                    className={cn(
                      "flex h-10 w-10 items-center justify-center rounded-md text-sm font-medium transition-colors duration-quick",
                      currentPage === pageNumber
                        ? "bg-accent text-fg-on-accent"
                        : "text-fg-2 hover:bg-surface-2 hover:text-fg-1",
                    )}
                  >
                    {pageNumber}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => setCurrentPage((prev) => Math.min(prev + 1, totalPages))}
              disabled={currentPage === totalPages}
              className={pageButton}
            >
              Próximo
            </button>
          </nav>
        </div>
      )}
    </div>
  );
}
