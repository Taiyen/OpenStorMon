import { DownOutlined, LeftOutlined, RightOutlined, UpOutlined } from '@ant-design/icons';
import { createContext, useEffect, useRef, useState, type JSX } from 'react';
import './Calendar.less';
import XmMonthPage from './XmMonthPage';
import XmYearPage from './XmYearPage';
import { MONTHS } from './utils';

interface SelectedDay {
  year: number;
  month: number;
  day: number;
}

interface Context {
  activeYear: number;
  activeMonth: number;
  selectedDate?: SelectedDay;
  handleSelectYear: (year: number) => () => void;
  handleSelectDay: (day: number) => (e: React.MouseEvent<HTMLButtonElement>) => void;
  time: Date;
  isTimeValid?: (time: Date) => boolean;
  renderCells?: (value: string, time: Date, calendarTime: Date) => JSX.Element;
}

export const CalendarContext = createContext<Context>(undefined);

interface XmCalendarProps {
  time: Date;
  className?: string;
  footer?: JSX.Element;
  onChange?: (time: Date) => void;
  onBlur?: (e: React.FocusEvent<HTMLElement>) => void;
  isTimeValid?: (time: Date) => boolean;
  renderCells?: (value: string, time: Date, calendarTime: Date) => JSX.Element;
}

const XmCalendar = ({ time, className, onChange, footer, onBlur, ...rest }: XmCalendarProps) => {
  const init = useRef(false);
  const [mode, setMode] = useState<"day" | "year">("day");
  const [year, setYear] = useState<number>();
  const [month, setMonth] = useState<number>();
  const [selectedDate, setSelectedDate] = useState<SelectedDay>();
  const calendarRef = useRef<HTMLDivElement>(undefined);

  useEffect(() => {
    setYear(time.getFullYear());
    setMonth(time.getMonth());
    setSelectedDate({ year: time.getFullYear(), month: time.getMonth(), day: time.getDate() })
  }, [time]);

  useEffect(() => {
    calendarRef.current.focus();
  }, [mode]);

  useEffect(() => {
    if (!init.current) {
      init.current = true;

      return;
    }

    const { day } = selectedDate;
    const newDate = new Date(year, month, day, time.getHours(), time.getMinutes());
    if (time.getTime() !== newDate.getTime())
      onChange(newDate);
  }, [selectedDate]);

  const handleNextMonth = () => {
    setMonth(prev => {
      if (prev === 11) {
        setYear(prev => prev + 1);
        return 0;
      }

      return prev + 1;
    });
  };

  const handlePrevMonth = () => {
    setMonth(prev => {
      if (prev === 0) {
        setYear(prev => prev - 1);
        return 11;
      }

      return prev - 1;
    });
  };

  const handleSwitchMode = (mode: "day" | "year") => () => setMode(mode);
  const handleSelectYear = (year: number) => () => {
    setYear(year);
    setMode('day');
  };

  const handleSelectDay = (day: number) => (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    setSelectedDate({ year, month, day });
  }

  const handleBlur = (e: React.FocusEvent<HTMLElement>) => {
    if (!(calendarRef.current.contains(e.relatedTarget)) && onBlur)
      onBlur(e);
  };

  return (
    <div className={`calendar ${className}`} id='main-calendar-wrapper' tabIndex={1} ref={calendarRef} onBlur={handleBlur}>
      <div className='controls'>
        <span>{`${MONTHS[month]} `}
          <span>
            {`${year} `}
            {mode === "day" ? <DownOutlined onClick={handleSwitchMode("year")} /> : <UpOutlined onClick={handleSwitchMode("day")} />}
          </span>
        </span>
        {mode === "day" ?
          <div>
            <LeftOutlined onClick={handlePrevMonth} />
            <RightOutlined onClick={handleNextMonth} />
          </div> : null
        }
      </div>
      <div className="calendar-content">
        <CalendarContext.Provider value={{ time, handleSelectYear, handleSelectDay, activeYear: year, activeMonth: month, selectedDate: selectedDate, ...rest }}>
          {mode === "day" ? <XmMonthPage year={year} month={month} /> : <XmYearPage year={year} />}
        </CalendarContext.Provider>
      </div>
      {footer}
    </div>
  );
};

export default XmCalendar;