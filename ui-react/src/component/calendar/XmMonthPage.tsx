
import { useContext, useEffect, useState, type JSX } from 'react';
import { CalendarContext } from './XmCalendar';
import { DAYS } from './utils';

interface XmMonthPageProps {
  year: number,
  month: number,
}

const XmMonthPage = ({ year, month }: XmMonthPageProps) => {
  const time = new Date(year, month);

  return (
    <table>
      <MonthDaysThead />
      <MonthTbody time={time} />
    </table>
  );
};

const MonthDaysThead = () => {
  return (
    <thead>
      <tr>
        {DAYS.map(day => <th key={day}>{day}</th>)}
      </tr>
    </thead>
  );
};

const MonthTbody = ({ time }: { time: Date }) => {
  const onePageData = getDataForOneCalendarPage(time);

  return (
    <tbody>
      {onePageData.map((week, indx) => (
        <WeekRow week={week} key={`week-${indx + 1}`} time={time} />
      ))}
    </tbody>
  );
};

const getDataForOneCalendarPage = (time: Date) => {
  const numberOfDaysInMoth = getNumberOfDaysInMoth(time.getFullYear(), time.getMonth());
  const firstDayOfMonth = getFirstDayOfMonth(time.getFullYear(), time.getMonth());
  const rows: number[][] = [];
  const oneWeek: number[] = [];
  for (let dayInMonth = 1; dayInMonth <= numberOfDaysInMoth; dayInMonth++) {
    const day = (dayInMonth - 2 + firstDayOfMonth) % 7;
    oneWeek[day] = dayInMonth;

    if (oneWeek[6]) {
      rows.push([...oneWeek]);
      oneWeek.length = 0;
    }
  }

  if (oneWeek.length)
    rows.push(oneWeek);

  return rows;
};

const getNumberOfDaysInMoth = (year: number, month: number) => (new Date(year, month + 1, 0).getDate());
const getFirstDayOfMonth = (year: number, month: number) => (new Date(year, month).getDay());

interface WeekProps {
  week: number[];
  time: Date;
}

const WeekRow = ({ week, time }: WeekProps) => {
  const days: JSX.Element[] = [];

  for (let x = 0; x < week.length; x++)
    days.push(<DayCell key={DAYS[x]} day={week[x]} time={time} />);

  return (
    <tr>
      {days}
    </tr>
  );
};

interface DayCellProps {
  day: number;
  time: Date;
}

const DayCell = ({ day, time }: DayCellProps) => {
  const {
    time: timeSelect,
    handleSelectDay,
    selectedDate,
    activeYear,
    activeMonth,
    isTimeValid,
    renderCells
  } = useContext(CalendarContext);
  const [selectedTime, setSelectedTime] = useState<Date>();

  useEffect(() => {
    setSelectedTime(prev => {
      if (!day)
        return prev;

      return new Date(time.getFullYear(), time.getMonth(), day, timeSelect.getHours(), timeSelect.getMinutes(), 0, 0);
    });
  }, [time, timeSelect]);

  if (!day)
    return <th />;

  if (!isTimeValid || isTimeValid(selectedTime)) {
    return (
      <th>

        <div className='day-cell-wrapper'>
          <button className={activeYear === selectedDate.year && activeMonth === selectedDate.month && selectedDate.day === day ? 'day-cell day-cell-valid day-active' : "day-cell day-cell-valid"} onClick={handleSelectDay(day)}>
            {renderCells ? renderCells(day.toString(), new Date(activeYear, activeMonth, day), new Date(selectedDate.year, selectedDate.month, selectedDate.day, 0, 0, 0, 0)) : <div className='day-cell-inner'>{day}</div>}
          </button>
        </div>
      </th>
    );
  }

  return (
    <th className='day-cell-th-invalid'>
      <div className='day-cell-wrapper'>
        <span className='day-cell day-cell-invalid'>
          {renderCells ? renderCells(day.toString(), new Date(activeYear, activeMonth, day), new Date(selectedDate.year, selectedDate.month, selectedDate.day, 0, 0, 0, 0)) : <div className='day-cell-inner'>{day}</div>}
        </span>
      </div>
    </th>
  );
};

export default XmMonthPage;