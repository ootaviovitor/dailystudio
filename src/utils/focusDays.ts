export const MIN_FOCUS_TOTAL_DAYS = 1;
export const MAX_FOCUS_TOTAL_DAYS = 365;

export const FOCUS_DAY_PRESETS = [7, 14, 21, 30, 90] as const;

export function normalizeFocusDays(currentDay: number, totalDays: number) {
  const rawTotal = Number.isFinite(totalDays) ? Math.round(totalDays) : 21;
  const safeTotal = Math.min(MAX_FOCUS_TOTAL_DAYS, Math.max(MIN_FOCUS_TOTAL_DAYS, rawTotal));
  const rawCurrent = Number.isFinite(currentDay) ? Math.round(currentDay) : 0;
  const safeCurrent = Math.min(safeTotal, Math.max(0, rawCurrent));
  return { currentDay: safeCurrent, totalDays: safeTotal };
}

export interface FocusGridLayout {
  columns: number;
  cellSize: number;
  gap: number;
  radius: number;
  iconSize: number;
}

export function getFocusGridLayout(totalDays: number): FocusGridLayout {
  const safeTotal = Math.min(MAX_FOCUS_TOTAL_DAYS, Math.max(MIN_FOCUS_TOTAL_DAYS, Math.round(totalDays)));
  if (safeTotal <= 7) {
    return { columns: safeTotal, cellSize: 66, gap: 14, radius: 16, iconSize: 32 };
  }
  if (safeTotal === 8) {
    return { columns: 4, cellSize: 66, gap: 14, radius: 16, iconSize: 32 };
  }
  if (safeTotal === 9) {
    return { columns: 3, cellSize: 66, gap: 14, radius: 16, iconSize: 32 };
  }
  if (safeTotal === 10) {
    return { columns: 5, cellSize: 64, gap: 14, radius: 16, iconSize: 30 };
  }
  if (safeTotal <= 14) {
    return { columns: 7, cellSize: 62, gap: 14, radius: 15, iconSize: 30 };
  }
  if (safeTotal === 15) {
    return { columns: 5, cellSize: 62, gap: 14, radius: 15, iconSize: 30 };
  }
  if (safeTotal <= 35) {
    return { columns: 7, cellSize: 60, gap: 13, radius: 14, iconSize: 28 };
  }
  if (safeTotal <= 50) {
    return { columns: 10, cellSize: 48, gap: 10, radius: 11, iconSize: 23 };
  }
  if (safeTotal <= 100) {
    return { columns: 10, cellSize: 44, gap: 9, radius: 10, iconSize: 21 };
  }
  return { columns: 15, cellSize: 32, gap: 6, radius: 7, iconSize: 16 };
}

export function toggleFocusDayCell(currentDay: number, totalDays: number, index: number): number {
  const { currentDay: safeCurrent, totalDays: safeTotal } = normalizeFocusDays(currentDay, totalDays);
  const dayNumber = Math.min(safeTotal, Math.max(1, index + 1));
  return dayNumber === safeCurrent ? dayNumber - 1 : dayNumber;
}
