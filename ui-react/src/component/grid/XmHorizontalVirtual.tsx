import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ColProps } from "./gridTypes";

interface XmHorizontalVirtualProps {
  columns: ColProps<unknown>[];
  maxVisibleColumns: number;
  children: (visibleColumns: ColProps<unknown>[], scrollLeft: number) => React.ReactNode;
}

/**
 * Horizontal virtualization component for tables with many columns
 * Renders only visible columns to improve performance
 */
export function XmHorizontalVirtual({ columns, maxVisibleColumns, children }: XmHorizontalVirtualProps) {
  const [scrollLeft, setScrollLeft] = useState(0);
  const [containerWidth, setContainerWidth] = useState(0);

  // Calculate visible column range based on scroll position
  const visibleRange = useMemo(() => {
    if (!columns.length) return { start: 0, end: 0 };

    // Estimate column width (can be made more precise)
    const estimatedColumnWidth = Math.max(100, containerWidth / maxVisibleColumns);
    const scrollColumns = Math.floor(scrollLeft / estimatedColumnWidth);

    const start = Math.max(0, scrollColumns - 2); // Buffer of 2 columns
    const end = Math.min(columns.length, start + maxVisibleColumns + 4); // Buffer of 2 on each side

    return { start, end };
  }, [scrollLeft, columns.length, maxVisibleColumns, containerWidth]);

  // Get visible columns
  const visibleColumns = useMemo(() => {
    return columns.slice(visibleRange.start, visibleRange.end);
  }, [columns, visibleRange]);

  // Handle scroll events
  const handleScroll = useCallback((e: React.UIEvent<HTMLElement>) => {
    const scrollLeft = e.currentTarget.scrollLeft;
    setScrollLeft(scrollLeft);
  }, []);

  // Update container width on resize
  useEffect(() => {
    const updateWidth = () => {
      // This would need to be connected to actual container
      setContainerWidth(window.innerWidth);
    };

    window.addEventListener('resize', updateWidth);
    updateWidth();

    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  return (
    <div onScroll={handleScroll} style={{ overflow: 'auto', width: '100%' }}>
      {children(visibleColumns, scrollLeft)}
    </div>
  );
}

/**
 * Hook for horizontal virtualization logic
 */
export function useHorizontalVirtual(columns: ColProps<unknown>[], maxVisibleColumns: number = 30) {
  const [scrollLeft, setScrollLeft] = useState(0);
  const [containerWidth, setContainerWidth] = useState(1200); // Default width

  const visibleRange = useMemo(() => {
    if (!columns.length) return { start: 0, end: columns.length };

    // For Gantt tables, assume fixed column width
    const columnWidth = 60; // Gantt columns are typically narrow
    const visibleColumnsCount = Math.min(maxVisibleColumns, Math.floor(containerWidth / columnWidth));
    const scrollColumns = Math.floor(scrollLeft / columnWidth);

    const start = Math.max(0, scrollColumns);
    const end = Math.min(columns.length, start + visibleColumnsCount);

    return { start, end };
  }, [scrollLeft, columns.length, maxVisibleColumns, containerWidth]);

  const visibleColumns = useMemo(() => {
    // Always include fixed columns (like Drive ID)
    const fixedColumns = columns.filter(col => col.fixed);
    const scrollableColumns = columns.filter(col => !col.fixed);

    const visibleScrollableColumns = scrollableColumns.slice(
      Math.max(0, visibleRange.start - fixedColumns.length),
      Math.max(0, visibleRange.end - fixedColumns.length)
    );

    return [...fixedColumns, ...visibleScrollableColumns];
  }, [columns, visibleRange]);

  const handleScroll = useCallback((scrollLeft: number) => {
    setScrollLeft(scrollLeft);
  }, []);

  return {
    visibleColumns,
    handleScroll,
    scrollLeft,
    isVirtualized: columns.length > maxVisibleColumns
  };
}