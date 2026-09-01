import { useContext, useEffect, useState } from "react";
import { CalendarContext } from './XmCalendar';

interface XmYearPageProps {
  year: number;
}

const XmYearPage = ({ year }: XmYearPageProps) => {
  const [yearsList] = useState<number[][]>([makeYearsBlock(year - 28), makeYearsBlock(year), makeYearsBlock(year + 28)]);

  return <div className='years-container' id={YEAR_PAGE_ID}>
    {yearsList.map(block => block.map(y => <YearBtn key={y} year={y} />))}
  </div>;
};

const YearBtn = ({ year }: XmYearPageProps) => {
  const { time, handleSelectYear, activeYear, isTimeValid } = useContext(CalendarContext);
  const [selectedTime, setSelectedTime] = useState<Date>();

  useEffect(() => {
    const timeOfThisYear = new Date(time);
    timeOfThisYear.setFullYear(year);
    setSelectedTime(timeOfThisYear);
  }, [time]);

  useEffect(() => {
    if (activeYear !== year)
      return;

    const activeYearBtn = document.getElementById('year-active');
    document.getElementById(YEAR_PAGE_ID).scrollTop = activeYearBtn.offsetTop / 1.5;
  }, [activeYear, year]);

  if (!isTimeValid || isTimeValid(selectedTime))
    return (
      <div className="year-item-wrapper" key={year}>
        <button className="year-item" id={activeYear === year ? 'year-active' : undefined} onClick={handleSelectYear(year)}>{year}</button>
      </div>
    );

  return (
    <div className="year-item-wrapper invalid" key={year}>
      <div className="year-item">{year}</div>
    </div>
  );
}

const makeYearsBlock = (start: number): number[] => Array.from({ length: (start + 28 - start) / 1 }, (value, index) => start + index * 1);
const YEAR_PAGE_ID = 'year-content-page-id';

export default XmYearPage;
