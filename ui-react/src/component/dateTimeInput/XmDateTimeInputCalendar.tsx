import { Button } from "antd";
import { useEffect, useState, type JSX } from "react";
import useDetectScrolling from "src/hook/useDetectScrolling";
import XmCalendar from "../calendar/XmCalendar";
import './DateTimeInput.less';
import { CalendarPosition } from "./utils";

interface XmDateTimeInputCalendarProps {
  time: Date;
  onClose: () => void;
  onOk: (time: Date) => void;
  onBlur: (e: React.FocusEvent<HTMLElement>) => void;
  footer?: JSX.Element;
  isTimeValid?: (time: Date) => boolean;
  renderCalendarCells?: (value: string, time: Date, calendarTime: Date) => JSX.Element;
  positionOfCalendar?: CalendarPosition;
}

const XmDateTimeInputCalendar = ({ time, onOk, onClose, footer, positionOfCalendar = 'bottom', renderCalendarCells, ...rest }: XmDateTimeInputCalendarProps) => {
  const [positionY, setPositionY] = useState(0);
  const isScrolled = useDetectScrolling(500);
  const calendarClassName = classNamePosition(positionOfCalendar, positionY);
  const [timeWrapper, setTimeWrapper] = useState(time.getTime ? time : new Date());

  useEffect(() => {
    if (isScrolled)
      return;

    setPositionY(getPositionYOfElementById(calendarId));
  }, [isScrolled]);

  const handleChange = (time: Date) => setTimeWrapper(time);
  const handleClick = () => {
    onOk(timeWrapper);
    onClose();
  };

  if (positionY == 0)
    return null;

  return (
    <XmCalendar
      time={time}
      className={calendarClassName}
      onChange={handleChange}
      footer={<CalendarFooter onClick={handleClick} footer={footer} />}
      renderCells={renderCalendarCells}
      {...rest}
    />
  );
};

const calendarId = 'picker-container';
const getPositionYOfElementById = (elementId: string) => {
  const rect = document.getElementById(elementId).getBoundingClientRect();
  return rect.y;
};

interface CalendarFooterProps {
  onClick: () => void;
  footer?: JSX.Element;
}

const CalendarFooter = ({ onClick, footer }: CalendarFooterProps) => {
  return (
    <div className="calendar-page-footer">
      {footer}
      <Button onClick={onClick}>Ok</Button>
    </div>
  );
};

const classNamePosition = (preferredPosition: CalendarPosition, yOffset: number) => {
  if (preferredPosition === 'bottom')
    return yOffset + heightOfCalender < window.innerHeight ? 'calendar-bottom' : 'calendar-top';

  return yOffset > heightOfCalender ? 'calendar-top' : 'calendar-bottom';
};

// TODO: testing value, should be calculated
const heightOfCalender = 28 * 12;

export default XmDateTimeInputCalendar;