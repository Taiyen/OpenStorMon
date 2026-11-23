import { Tooltip } from 'antd';
import { useEffect, useRef, useState } from 'react';
import XmDateTimeInput, { AllowedUndefDate, XmDateTimeInputProps, isDate } from '../dateTimeInput/XmDateTimeInput';
import './DateTimePicker.less';
import XmRangeSelect from './XmRangeSelect';

export interface TimeRange {
  start: AllowedUndefDate;
  end: AllowedUndefDate;
}

interface XmDateTimePickerProps {
  output: (value: TimeRange) => void;
  time?: TimeRange;
  className?: string;
  invalidSelectErrMsg?: string;
  showRangePicker?: boolean;
  inputLabels?: { start: string; end: string };
  disabled?: boolean;
}

const XmDateTimePicker = ({ time, className, output, inputLabels }: XmDateTimePickerProps) => {
  const [selectedTime, setTime] = useState<TimeRange>({ start: undefined, end: undefined });
  const pickersAreValidated = useRef<Record<Picker, boolean>>({ start: time ? isDate(time.start) : false, end: time ? isDate(time.end) : false });
  const [error, setError] = useState<boolean>(false);
  const [rangeSelected, setRangeSelected] = useState(0);
  const selectedTimeCopy = useRef<TimeRange>(undefined);
  const oppositeSelectTime = oppositePickerTime(rangeSelected ? selectedTimeCopy.current : selectedTime);

  useEffect(() => {
    if (!time)
      return;

    setTime(time);
    if (isDate(time.start) && isDate(time.end))
      setError(time.end.getTime() <= time.start.getTime());
  }, [time]);

  const handleChange = (type: Picker) => (time: Date) => {
    let newTime: TimeRange;
    if (rangeSelected) {
      pickersAreValidated.current = { start: true, end: true };
      newTime = type === 'end' ? { start: new Date(selectedTimeCopy.current.start), end: time } : { end: new Date(selectedTimeCopy.current.end), start: time };
    } else {
      pickersAreValidated.current[type] = true;
      newTime = { ...selectedTime, [type]: time };
    }

    setTime(newTime);
    const errorState = isError(type)(time);
    setError(errorState);
    setRangeSelected(0);
    if (!errorState)
      output(newTime);
  };

  const isError = (type: Picker) => (time: Date) => {
    const oppSelectTime = oppositeSelectTime(type);
    oppSelectTime.setSeconds(0, 0);
    time.setSeconds(0, 0);
    if (!isDate(oppSelectTime) || !isDate(time))
      return true;

    if (type == 'end')
      return time.getTime() <= oppSelectTime.getTime();

    return time.getTime() >= oppSelectTime.getTime();
  };

  const isTimeValid = (type: Picker) => (time: Date) => {
    const oppSelectTime = oppositeSelectTime(type);
    if (!isDate(oppSelectTime) || !isDate(time))
      return true;

    oppSelectTime.setSeconds(0, 0);
    time.setSeconds(0, 0);
    if (time.getTime() == oppSelectTime.getTime())
      return false;

    if (type == 'end')
      return time.getTime() > oppSelectTime.getTime();

    return time.getTime() < oppSelectTime.getTime();
  };

  const renderCells = (type: Picker) => (function renderCellInner(value: string, time: Date, calendarTime: Date) {
    const selectTime = new Date(calendarTime);
    const oppSelectTime = oppositeSelectTime(type);
    oppSelectTime.setHours(0, 0, 0, 0);
    selectTime.setHours(0, 0, 0, 0);

    if (oppSelectTime.getTime() == time.getTime() && oppSelectTime.getTime() == selectTime.getTime()) {
      return (
        <Tooltip title='start & end'>
          <div className='day-cell-inner same-cell-for-both'><div>{value}</div></div>
        </Tooltip>
      );
    }

    if (selectTime.getTime() == time.getTime()) {
      return (
        <Tooltip title={type}>
          <div className='day-cell-inner active'><div>{value}</div></div>
        </Tooltip>
      );
    }

    if (oppSelectTime.getTime() == time.getTime()) {
      return (
        <Tooltip title={oppositePicker(type)}>
          <div className='day-cell-inner opposite'><div>{value}</div></div>
        </Tooltip>
      );
    }

    return <div className='day-cell-inner'>{value}</div>;
  });

  const handleSelectRange = (range: number) => {
    const end = new Date();
    const start = new Date(end)

    start.setTime(start.getTime() - range);

    selectedTimeCopy.current = { start, end };
    setRangeSelected(range);
  };

  const handleOnCalendarBlur = () => {
    if (!rangeSelected || !selectedTimeCopy.current)
      return;

    setRangeSelected(0);
  };

  return (
    <div className={className ? `past-picker-wrapper ${className}` : 'past-picker-wrapper'}>
      <div className='past-picker-container'>
        {[PICKERS.start, PICKERS.end].map((type: Picker) => (
          <PickerWrapper key={type}
            type={type}
            time={rangeSelected ? selectedTimeCopy.current[type] : selectedTime[type]}
            onChange={handleChange(type)}
            label={inputLabels[type]}
            isTimeValid={isTimeValid(type)}
            renderCalendarCells={renderCells(type)}
            className={error ? 'error' : null}
            positionOfCalendar={type === 'start' ? 'top' : 'bottom'}
            showErrorState={pickersAreValidated.current[type]}
            setPicker={handleSelectRange}
            onCalendarBlur={handleOnCalendarBlur}
          />
        ))}
      </div>
    </div>
  );
};

const oppositePicker = (type: Picker): Picker => type == 'start' ? 'end' : 'start';
const oppositePickerTime = (range: TimeRange) => (type: Picker) => {
  return new Date(range[oppositePicker(type)]);
};

interface PickerWrapperProps extends XmDateTimeInputProps {
  type: Picker;
  label?: string;
  setPicker: (range: number) => void;
}

const PickerWrapper = ({ type, label, setPicker, ...rest }: PickerWrapperProps) => {
  return (
    <div className={`past-picker past-picker-${type}`}>
      {label && (
        <div className='past-picker-label'>
          <label htmlFor={`${type}-picker`} className='past-picker-label-text'>
            {label}
          </label>
        </div>
      )}
      <XmDateTimeInput key={type}
        id={`calendar-icon-id-${type}`}
        footer={<XmRangeSelect onSelect={setPicker} />}
        existClass={'range-select-for-data-time'}
        {...rest}
      />
    </div>
  );
}

const PICKERS = {
  start: 'start',
  end: 'end'
} as const;

type Picker = typeof PICKERS[keyof typeof PICKERS];

export default XmDateTimePicker;