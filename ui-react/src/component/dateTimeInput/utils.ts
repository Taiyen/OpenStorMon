export interface TimeSplit {
  year: number | 'YYYY';
  month: number | 'MM';
  day: number | 'DD';
  hour: number | 'hh';
  min: number | 'mm';
  aa: 'AM' | 'PM' | 'aa';
}

export interface SetTimeParm {
  value: number
  nextPosition: boolean,
  resetHourGlass?: boolean,
}

export type DefValue = 'YYYY' | 'MM' | 'DD' | 'hh' | 'mm' | 'aa';
export type Aa = "AM" | "PM" | "aa";
export type WithoutAa = keyof Omit<TimeSplit, 'aa'>;
export type CalendarPosition = 'top' | 'bottom';
export const PARTS_ORDER = ['M', 'D', 'Y', 'h', 'm', 'a'] as const;
export type Position = typeof PARTS_ORDER[number];
export type Part = keyof TimeSplit;
export const PARTS: Record<Position, Part> = {
  M: 'month',
  D: 'day',
  Y: 'year',
  h: 'hour',
  m: 'min',
  a: 'aa'
};

export const KEYS = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowDown: -1,
  ArrowUp: 1,
  KeyA: 1, // set aa to AM
  KeyP: -1, // set aa to PM
} as const;