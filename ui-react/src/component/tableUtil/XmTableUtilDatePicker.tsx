import { DateUtil } from "@dto/util/DateUtil";
import { DatePicker } from 'antd';
import { SizeType } from 'antd/es/config-provider/SizeContext';
import dayjs, { Dayjs } from 'dayjs';
import { FC, useState } from 'react';
import { GLOB } from 'src/util/Glob';
;
;
;
;

interface XmTableUtilDatePickerProps {
  initialDate?: number;
  onDateChange?: (start: number, end: number) => void;
  isLoadingRangeDate?: boolean;
  size?: SizeType;
}

const XmTableUtilDatePicker: FC<XmTableUtilDatePickerProps> = ({
  initialDate,
  onDateChange,
  isLoadingRangeDate = false,
  size = 'middle',
}) => {
  const [date, setDate] = useState<Dayjs>(
    initialDate ? dayjs(initialDate * 1000) : dayjs()
  );

  const disabledDate = (current: Dayjs): boolean => {
    if (!current) return false;
    // Use user's timezone (set globally by DateUtil.setOffset)
    const todayEnd = dayjs().tz().endOf('day');
    const currentDate = dayjs(current.valueOf()).tz();
    const isDisabled = currentDate.isAfter(todayEnd);

    return isDisabled;
  };

  const handleDateChange = (newDate: Dayjs) => {
    setDate(newDate);

    if (newDate && onDateChange) {
      // Get user's timezone
      const userTimezone = GLOB.userInfo?.timezone || 'Etc/UTC';

      // Convert moment date to YYYY-MM-DD string
      const dateStr = newDate.format('YYYY-MM-DD');
      const dateInUserTz = dayjs.tz(dateStr, userTimezone);
      const now = dayjs().tz();
      const isToday = dateInUserTz.isSame(now, 'day');

      // Get start of day in user's timezone
      const start = dateInUserTz.startOf('day').unix();
      const end = isToday ? now.unix() : dateInUserTz.endOf('day').unix();

      onDateChange(start, end);
    }
  };

  return (
    <DatePicker
      style={{ marginBottom: 12, alignSelf: 'center' }}
      size={size}
      value={date}
      onChange={handleDateChange}
      disabledDate={disabledDate}
      showTime={false}
      disabled={isLoadingRangeDate}
      format={DateUtil.DATE_FORMAT}
    />
  );
};

export default XmTableUtilDatePicker;
