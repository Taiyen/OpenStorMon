import { CalendarOutlined } from "@ant-design/icons";
import { useCallback, useEffect, useReducer, useRef, useState, type JSX } from "react";
import useDebounce from "src/hook/useDebounce";
import useHourGlass from "src/hook/useHourGlass";
import XmDateTimeInputCalendar from "./XmDateTimeInputCalendar";
import { Aa, CalendarPosition, DefValue, KEYS, PARTS, PARTS_ORDER, Position, SetTimeParm, TimeSplit, WithoutAa } from "./utils";

export type AllowedUndefDate = Date | undefined;
export interface XmDateTimeInputProps {
  time: AllowedUndefDate;
  showErrorState?: boolean;
  renderCalendarCells?: (value: string, time: Date, calendarTime: Date) => JSX.Element;
  positionOfCalendar?: CalendarPosition;
  onChange?: (time: Date) => void;
  isTimeValid?: (time: Date) => boolean;
  className?: string;
  id?: string;
  footer?: JSX.Element;
  existClass?: string; // any extra element, that should not trigger blur
  onCalendarBlur?: () => void;
}

const XmDateTimeInput = ({ time, onChange, onCalendarBlur, className, id, existClass, showErrorState = false, ...rest }: XmDateTimeInputProps) => {
  const [isVisible, setIsVisible] = useState(false);
  const [{ selectNext, timeSplit, startTimer, resetHourGlass, inputTime, error }, dispatch] = useReducer(reducer,
    {
      inputTime: time,
      timeSplit: time2TimeSplit(time),
      selectNext: false,
      startTimer: false,
      resetHourGlass: false,
      error: false,
    }
  );
  const [timeIsUp, resetTimer] = useHourGlass([startTimer], 2000);
  const input = useRef<HTMLInputElement>(undefined);
  const [position, setPosition] = useState<Position>('M');
  const selectPosition = useCallback((part: Position) => setSelection(input.current, part), []);
  const debouncedInputTime = useDebounce(inputTime, 700);

  useEffect(() => {
    if (!input.current)
      return;

    selectPosition(position);
    dispatch({ type: "UPDATE_SPLIT", payload: { time } });
  }, [time]);

  useEffect(() => {
    if (!isDate(inputTime) || timeSplit.aa === 'aa' || !input.current || isDate(time) && time.getTime() === inputTime.getTime())
      return;

    if (+timeSplit.year > 999 && isDate(inputTime))
      onChange(inputTime);
  }, [debouncedInputTime]);

  useEffect(() => {
    if (!input.current)
      return;

    const indx = getIndxOfPosition(position, 1);
    if (indx == 0)
      return;

    const newPosition = PARTS_ORDER[indx];
    selectPosition(newPosition);
    setPosition(newPosition);
  }, [selectNext, selectPosition]);

  useEffect(() => {
    resetTimer();
  }, [selectNext, resetHourGlass]);

  useEffect(() => {
    if (position)
      setIsVisible(false);
  }, [position]);

  const handleClick = (e: React.SyntheticEvent<HTMLDivElement, Event>) => {
    const target = e.target as HTMLInputElement;
    const selectPart: Position = getSelectPart(target.selectionStart);
    selectPosition(selectPart);
    setPosition(selectPart);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    selectPosition(position);
    if (position == 'a')
      return;

    const change = e.target.value[getChangeIndex[position]];
    if (isNaN(parseInt(change))) {
      selectPosition(position);
      return;
    }

    dispatch({ type: "KEY", payload: { part: position, modify: +change, timeIsUp } });
    selectPosition(position);
  };

  const handleKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!KEYS[e.code])
      return;

    e.preventDefault();
    if (position == 'a' && (e.code == "KeyP" || e.code == "KeyA")) {
      dispatch({ type: "CHANGE-MODE", payload: { part: position, modify: KEYS[e.code] } });
      selectPosition('a');
      return;
    }

    if (e.code == "ArrowDown" || e.code == "ArrowUp") {
      dispatch({ type: "ARROW", payload: { part: position, modify: KEYS[e.code] } });
      selectPosition(position);
      return;
    }

    const indx = getIndxOfPosition(position, KEYS[e.code]);
    const newPosition = PARTS_ORDER[indx];
    selectPosition(newPosition);
    setPosition(newPosition);
  };

  const handleClose = () => setIsVisible(false);
  const handleBlur = (e: React.FocusEvent<HTMLElement>) => {
    const footer = document.getElementsByClassName(existClass);
    if (footer.length && footer[0].contains(e.relatedTarget)) {
      document.getElementById('main-calendar-wrapper').focus();
      return;
    }

    if (e.relatedTarget?.id !== id) {
      setIsVisible(false);
      onCalendarBlur?.();
      return;
    }

    document.getElementById('main-calendar-wrapper').focus();
  };

  const handleShow = () => {
    setIsVisible(prev => !prev);
    setPosition(undefined);
  };

  const handleChangeCalendar = (time: Date) => {
    setIsVisible(false);
    dispatch({ type: "UPDATE_SPLIT", payload: { time } });
  };

  return (
    <div className={className ? `calendar-input-wrapper ${className}` : 'calendar-input-wrapper'} id={calendarId}>
      <div className={showErrorState && error ? 'calendar-input-container error' : 'calendar-input-container'} >
        <input
          className="calendar-input"
          type="text"
          id="date-time-pick"
          placeholder={placeholder}
          value={getInputValue(timeSplit)}
          ref={input}
          onClick={handleClick}
          onChange={handleChange}
          onKeyDown={handleKey}
        />
        <CalendarOutlined className={isVisible ? 'icon icon-open' : 'icon'} onClick={handleShow} id={id} />
      </div>
      {isVisible ?
        <XmDateTimeInputCalendar
          time={isDate(inputTime) ? inputTime : new Date()}
          onClose={handleClose}
          onOk={handleChangeCalendar}
          onBlur={handleBlur}
          {...rest}
        /> : null
      }
    </div>
  );
};

interface State {
  inputTime: AllowedUndefDate;
  timeSplit: TimeSplit;
  selectNext: boolean;
  startTimer: boolean;
  resetHourGlass: boolean;
  error: boolean;
}

interface Payload {
  modify?: number;
  part?: Position;
  timeIsUp?: boolean;
  time?: Date;
}

type DISPATCH_TYPES = readonly ["ARROW", "KEY", "CHANGE-MODE", "UPDATE_SPLIT"];
type DispatchType = DISPATCH_TYPES[number];
interface Dispatch {
  type: DispatchType; // This part uses the type
  payload: Payload;
}

const reducer = (state: State, { type, payload: { modify, part, timeIsUp, time } }: Dispatch): State => {
  const { timeSplit } = state;

  if (type === "ARROW") {
    if (PARTS[part] === 'aa' && !isDate(dateWithUndef(timeSplit)))
      return checkErrorState({ ...state, timeSplit: { ...state.timeSplit, aa: checkAaDef(timeSplit.aa) }, inputTime: undefined });

    const redirect = (callback: (timeSplit: TimeSplit, modify: number) => TimeSplit) => (): TimeSplit => callback(timeSplit, modify);
    const arrowState: Record<Position, () => TimeSplit> = {
      "Y": redirect(getTimeNewValueYear),
      "M": redirect(getTimeNewValueMonth),
      "D": redirect(getTimeNewValueDay),
      "h": redirect(getTimeNewValueHour),
      "m": redirect(getTimeNewValueMin),
      "a": redirect(getTimeNewValueAa),
    };

    const newSplit = arrowState[part]();
    const inputTime = new Date(+newSplit.year, +newSplit.month, +newSplit.day, +newSplit.hour, +newSplit.min);

    return checkErrorState({ ...state, timeSplit: newSplit, inputTime: isDate(inputTime) ? inputTime : undefined });
  }

  if (type == "CHANGE-MODE") {
    const { year, month, day, hour, min } = timeSplit;
    const inputTime = new Date(+year, +month, +day, +hour, +min);
    if (!isDate(inputTime))
      return checkErrorState({ ...state, timeSplit: { ...state.timeSplit, aa: modify == 1 ? 'AM' : 'PM' }, inputTime: undefined });

    const newSplit = changeAaArrow(inputTime, modify == 1 ? 'PM' : 'AM');

    return checkErrorState({ ...state, timeSplit: newSplit, inputTime: new Date(+newSplit.year, +newSplit.month, +newSplit.day, +newSplit.hour, +newSplit.min) });
  }

  if (type === "KEY") {
    const { year, month, day, hour, min, aa } = timeSplit;
    const getNumberOfDaysInMoth = (year: number, month: number) => (new Date(year, month + 1, 0).getDate());
    const arrowState: Record<"M" | "D" | "Y" | "h" | "m", () => SetTimeParm> = {
      "Y": () => setYear(timeSplit.year === "YYYY" ? 0 : +year, modify, timeIsUp),
      "M": () => setMonth(checkDefByType.month(month) + 1, modify, timeIsUp),
      "D": () => setDay(checkDefByType.day(day), modify, timeIsUp, getNumberOfDaysInMoth(checkDefByType.year(year), checkDefByType.month(month))),
      "h": () => setHour(hourVal(aa, hour), modify, timeIsUp, checkAaDef(aa)),
      "m": () => setMin(checkDefByType.min(min), modify, timeIsUp),
    };

    const { nextPosition, value, resetHourGlass = false }: SetTimeParm = arrowState[part]();
    const newState = {
      ...state,
      resetHourGlass: resetHourGlass ? !resetHourGlass : resetHourGlass,
      startTimer: resetHourGlass ? state.startTimer : !state.startTimer,
      selectNext: nextPosition ? !state.selectNext : state.selectNext,
      timeSplit: { ...state.timeSplit, [PARTS[part]]: value }
    };

    const { timeSplit: newTimeSplit } = newState;
    const inputTime = new Date(+newTimeSplit.year, +newTimeSplit.month, +newTimeSplit.day, +newTimeSplit.hour, +newTimeSplit.min);
    return checkErrorState({ ...newState, inputTime: inputTime.getTime ? inputTime : undefined });
  }

  if (type == "UPDATE_SPLIT")
    return checkErrorState({ ...state, timeSplit: time2TimeSplit(time), inputTime: time });

  return state;
};

const checkErrorState = (state: State): State => {
  const { timeSplit, inputTime } = state;
  const checkedDate = isDate(inputTime);

  return { ...state, error: !(checkedDate && timeSplit.aa !== 'aa') };
};

const checkAaDef = (aa: Aa) => aa === 'aa' || aa === 'PM' ? 'AM' : 'PM';
const checkDef = (def: DefValue, min = 0) => (value: number | DefValue, modify = 0): number => {
  if (value === def)
    return modify < 0 ? min + modify : min;

  return +value + modify;
};

const checkDefByType: Record<keyof Omit<TimeSplit, 'aa'>, (value: number | DefValue, modify?: number) => number> = {
  year: checkDef('YYYY', new Date().getFullYear()),
  month: checkDef('MM'),
  day: checkDef('DD', 1),
  hour: checkDef('hh', 1),
  min: checkDef('mm'),
};

const dateWithUndef = (timeSplit: TimeSplit, change?: { key: WithoutAa, modify: number; }): Date => {
  const copySplit = { ...timeSplit };
  if (change)
    copySplit[change.key] = checkDefByType[change.key](copySplit[change.key]) + change.modify;

  const { year, month, day, hour, min } = copySplit;
  return new Date(+year, +month, +day, +hour, +min);
};

const getTimeNewValueMin = (timeSplit: TimeSplit, modify: number) => {
  return { ...timeSplit, min: getTimeNewValue(checkDefByType.min(timeSplit.min, modify), { min: -1, max: 59 }) };
};

const getTimeNewValueHour = (timeSplit: TimeSplit, modify: number) => {
  return { ...timeSplit, hour: getTimeNewValue(checkDefByType.hour(timeSplit.hour, modify), timeSplit.aa === 'PM' ? { min: 12, max: 24 } : { min: 0, max: 12 }) };
};

const getTimeNewValueYear = (timeSplit: TimeSplit, modify: number) => {
  return { ...timeSplit, year: getTimeNewValue(checkDefByType.year(timeSplit.year, modify), { min: 1969, max: 9000 }) };
};

const getTimeNewValueMonth = (timeSplit: TimeSplit, modify: number) => {
  const d = dateWithUndef(timeSplit, { key: PARTS.M as WithoutAa, modify });
  if (!isDate(d))
    return { ...timeSplit, month: getTimeNewValue(checkDefByType.month(timeSplit.month, modify), { min: -1, max: 11 }) };

  return time2TimeSplit(d);
};

const getTimeNewValueDay = (timeSplit: TimeSplit, modify: number) => {
  const d = dateWithUndef(timeSplit, { key: PARTS.D as WithoutAa, modify });
  if (!isDate(d))
    return { ...timeSplit, day: getTimeNewValue(checkDefByType.day(timeSplit.day, modify), { min: 0, max: 31 }) };

  return time2TimeSplit(d);
};

const getTimeNewValueAa = (timeSplit: TimeSplit, modify: number): TimeSplit => {
  const d = dateWithUndef(timeSplit);
  if (!isDate(d))
    return { ...timeSplit, aa: checkAaDef(timeSplit.aa) };

  return changeAaArrow(d, timeSplit.aa);
};

const hourVal = (aa: "AM" | "PM" | "aa", hour: number | 'hh') => {
  if (aa === 'aa') {
    if (hour === 'hh')
      return 0;

    return hour - 12;
  }

  if (aa == 'AM') {
    if (hour === 'hh')
      return 0;

    return hour;
  }

  if (hour === 'hh')
    return 0;

  return hour - 12;
};

const getTimeNewValue = (value: number, { min, max }: { min: number, max: number; }) => {
  if (value <= min)
    return max;

  if (value >= max + 1)
    return min + 1;

  return value;
};

const setYear = (value: number, valueNew: number, timeIsUp: boolean): SetTimeParm => {
  if (timeIsUp || value > 999)
    return { nextPosition: false, value: valueNew };

  if (value >= 100)
    return { nextPosition: true, value: +`${value}${valueNew}`, resetHourGlass: true };

  return { nextPosition: false, value: +`${value}${valueNew}` };
};

const setMonth = (value: number, valueNew: number, timeIsUp: boolean): SetTimeParm => {
  if (valueNew == 0 && value != 1)
    return { nextPosition: false, value: value - 1, resetHourGlass: true };

  if (timeIsUp)
    return { nextPosition: valueNew != 1, value: valueNew - 1 };

  if (valueNew <= 2 && value == 1)
    return { nextPosition: true, value: 9 + valueNew, resetHourGlass: true };

  if (valueNew == 1 && value > 1)
    return { nextPosition: false, value: 0 };

  return { nextPosition: true, value: valueNew - 1, resetHourGlass: true };
};

const setDay = (value: number, valueNew: number, timeIsUp: boolean, max: number): SetTimeParm => {
  const fistDigitOfMax = +String(max)[0];
  if (valueNew == 0 && (!(value > 0 && value <= fistDigitOfMax) || timeIsUp))
    return { nextPosition: false, value, resetHourGlass: true };

  if (timeIsUp)
    return { nextPosition: valueNew > fistDigitOfMax, value: valueNew };

  if (+`${value}${valueNew}` == max + 1) // set day to max if user don`t know if month has 30 or 31 days
    return { nextPosition: true, value: max, resetHourGlass: true };

  if (+`${value}${valueNew}` > max) // new number is bigger then max days in month
    return { nextPosition: valueNew > fistDigitOfMax, value: valueNew };

  if (valueNew <= fistDigitOfMax && value > fistDigitOfMax)
    return { nextPosition: false, value: valueNew };

  return { nextPosition: true, value: +`${value}${valueNew}`, resetHourGlass: true };
};

const setHour = (value: number, valueNew: number, timeIsUp: boolean, aa: 'AM' | 'PM'): SetTimeParm => {
  const setHour2AaRedirect = (nextPosition: boolean, hour: number, resetHourGlass = false) => setHour2Aa(nextPosition, hour, aa, resetHourGlass);
  if (valueNew == 0 && value != 1)
    return setHour2AaRedirect(false, value, true);

  if (timeIsUp)
    return setHour2AaRedirect(valueNew != 1, valueNew);

  if (valueNew <= 2 && value == 1)
    return setHour2AaRedirect(true, 10 + valueNew, true);

  if (valueNew == 1 && value > 1)
    return setHour2AaRedirect(false, 0);

  return setHour2AaRedirect(true, valueNew, true);
};

const setHour2Aa = (nextPosition: boolean, hour: number, aa: 'AM' | 'PM', resetHourGlass: boolean): SetTimeParm => ({ nextPosition, value: aa == 'PM' ? hour + 12 : hour, resetHourGlass });
const setMin = (value: number, valueNew: number, timeIsUp: boolean): SetTimeParm => {
  if (timeIsUp)
    return { nextPosition: valueNew > 5, value: valueNew };

  if (+`${value}${valueNew}` > 59) // new number is bigger then max days in month
    return { nextPosition: valueNew > 5, value: valueNew };

  return { nextPosition: true, value: +`${value}${valueNew}` };
};

const getIndxOfPosition = (activePosition: Position, shift: number) => {
  const indx = PARTS_ORDER.indexOf(activePosition) + shift;
  const lastIndx = PARTS_ORDER.length - 1;
  if (indx > lastIndx)
    return 0;
  else if (indx < 0)
    return lastIndx;

  return indx;
};

const changeAaArrow = (time: Date, aa: 'AM' | 'PM' | 'aa'): TimeSplit => {
  let newTime = new Date(time);
  const hour = time.getHours();

  if (aa !== 'aa') {
    if (hour != 12 && hour != 0)
      newTime = new Date(time.getFullYear(), time.getMonth(), time.getDate(), aa == 'AM' ? time.getHours() + 12 : time.getHours() - 12, time.getMinutes(), 0, 0);
    else {
      newTime = new Date(time.getFullYear(), time.getMonth(), time.getDate(), aa == 'AM' ? 0 : 12, time.getMinutes(), 0, 0);
    }
  }

  return { ...time2TimeSplit(newTime), aa: aa === 'aa' || aa === 'PM' ? 'AM' : 'PM' };
};

const time2TimeSplit = (time: AllowedUndefDate): TimeSplit => {
  const split: TimeSplit = {
    year: 'YYYY',
    month: 'MM',
    day: 'DD',
    hour: 'hh',
    min: 'mm',
    aa: 'aa'
  };

  if (!isDate(time))
    return split;

  split.year = time.getFullYear();
  split.month = time.getMonth();
  split.day = time.getDate();
  split.hour = time.getHours();
  split.min = time.getMinutes();
  split.aa = split.hour < 12 ? "AM" : "PM";

  return split;
};

const getSelectPart = (start: number): Position => {
  if (start <= 2) // month
    return "M";

  if (start <= 5) // day
    return "D";

  if (start <= 10) // year
    return "Y";

  if (start <= 13) // hourPARTS
    return "h";

  if (start <= 16) // min
    return "m";

  if (start <= 19) // aa
    return "a";

  return "D";
};

const setSelection = (input: HTMLInputElement, position: Position) => {
  const range = getSelectRange(position);
  setTimeout(() => input.setSelectionRange(range[0], range[1]));
};

const getSelectRange = (part: Position) => {
  if (part === 'M') // month
    return [0, 2];

  if (part === "D") // day
    return [3, 5];

  if (part === "Y") // year
    return [6, 10];

  if (part === "h") // hour
    return [11, 13];

  if (part === "m") // min
    return [14, 16];

  // aa
  return [17, 19];
};

const getChangeIndex: Record<Position, number> = {
  M: 0,
  D: 3,
  Y: 6,
  h: 11,
  m: 14,
  a: 17
};

const getInputValue = ({ year, month, day, hour, min, aa }: TimeSplit) => {
  const m = Number(month) || month === 0 ? addDigit(+month + 1) : month;
  const d = Number(day) ? addDigit(+day) : day;
  let hour12: number;
  let h = hour.toString();
  if (Number(hour) || hour === 0) {
    hour12 = +hour % 12;
    h = addDigit(hour12 || 12);
  }
  const mi = Number(min) || min === 0 ? addDigit(+min) : min;
  let y = year.toString();
  for (let x = y.length; x < 4; x++)
    y = `0${y}`;

  return `${m}/${d}/${y} ${h}:${mi} ${aa}`;
};

export const isDate = (time: Date): time is Date => {
  if (!time)
    return false;

  return !isNaN(time.getTime());
};

const addDigit = (num: number) => (num < 10 ? `0${num}` : `${num}`);
const placeholder = "MM/DD/YYYY hh:mm aa";
const calendarId = 'picker-container';

export default XmDateTimeInput;