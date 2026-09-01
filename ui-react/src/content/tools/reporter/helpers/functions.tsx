import { ExclamationCircleOutlined } from '@ant-design/icons';
import { IHwTypeBase, Item, Subsystem } from '@dto/architecture.dto';
import { CustomGroup } from '@dto/customGroup.dto';
import dayjs from 'dayjs';
import timezone from 'dayjs/plugin/timezone';
import utc from 'dayjs/plugin/utc';
import { Dispatch, SetStateAction } from 'react';
import { RRule } from 'rrule';
import { GLOB } from "src/util/Glob";
import { DataType, RRuleData } from '../../exporter/interfaces/interfacesForm';
import { ISavedReport } from '../interface/iReporterItemsModal';

// Extend dayjs with plugins
dayjs.extend(utc);
dayjs.extend(timezone);

export const setRRules = (
  rrulesData: RRuleData,
  setDataTableRecurrence: Dispatch<SetStateAction<DataType[]>>,
  setIntervalText: Dispatch<SetStateAction<string>>
) => {
  if (rrulesData) {
    // Get the timezone
    const timeZone = rrulesData.tzid || Intl.DateTimeFormat().resolvedOptions().timeZone;

    const modifiedRules = { ...rrulesData };

    // remove null/undefined values.
    if (Array.isArray(modifiedRules.byhour)) {
      modifiedRules.byhour = modifiedRules.byhour.filter((h) => h !== null && h !== undefined);
      if (modifiedRules.byhour.length === 0 || modifiedRules.byhour.length === undefined) {
        delete modifiedRules.byhour;
      }
    }

    const hasByhourArray = Array.isArray(modifiedRules.byhour) && modifiedRules.byhour.length > 0;
    const hasByhourNumber = typeof modifiedRules.byhour === 'number';
    if (!hasByhourArray && !hasByhourNumber) {
      const tzNow = dayjs().tz(timeZone);
      const startDate = new Date(Date.UTC(tzNow.year(), tzNow.month(), tzNow.date(), 0, 0, 0));
      modifiedRules.dtstart = startDate;
    }

    const rule = new RRule(modifiedRules);
    let newIntervalText = rule.toText().replace(' for 99 times', '');

    const hour = Array.isArray(modifiedRules.byhour)
      ? modifiedRules.byhour[0] ?? 0
      : typeof modifiedRules.byhour === 'number'
        ? (modifiedRules.byhour as number)
        : null;

    if (hour !== null && !newIntervalText.includes(' at ')) {
      const hourFormatted = hour.toString().padStart(2, '0');
      newIntervalText += ` at ${hourFormatted}:00`;
    }

    const entries: [string, DataType][] = rule.all().map((date) => {
      const y = date.getUTCFullYear();
      const m = String(date.getUTCMonth() + 1).padStart(2, '0');
      const d = String(date.getUTCDate()).padStart(2, '0');
      const entryHour = hour ?? 0;
      const h = String(entryHour).padStart(2, '0');

      const normalized = dayjs.tz(`${y}-${m}-${d} ${h}:00:00`, timeZone);
      const formatted = normalized.format('ddd MMM DD YYYY HH:mm:ss') + ` (${timeZone})`;
      return [formatted, { date: formatted, key: formatted }];
    });

    const ruleDataTable = Array.from(new Map<string, DataType>(entries).values());

    setDataTableRecurrence(ruleDataTable);
    setIntervalText(newIntervalText);
  }
};

export const returnHwTypeLabelFromArray = (array: IHwTypeBase[], str: string) =>
  str && array.find((element) => element.hw_type === str)?.label;

export const returnCustomGroupLabelFromArray = (array: CustomGroup[], str: string) =>
  str && array.find((element) => element.custom_group_id === str)?.label;

export const returnSubsystemLabelFromArray = (array: Subsystem[], str: string) =>
  str && array.find((element) => element.subsystem === str)?.label;

export const croppingStringForDayMonth = (str: string) =>
  str?.length > 50 ? str.substring(0, 48) + ' ... ' : str;

export const showUnSaveModal = (
  setIsOpenForm: Dispatch<SetStateAction<boolean>>,
  setIsGenerate: Dispatch<SetStateAction<boolean>>,
  setDataReport?: Dispatch<SetStateAction<ISavedReport>>
) => {
  GLOB.app.modal.confirm({
    title: 'Exit without saving?',
    icon: <ExclamationCircleOutlined />,
    content: 'All changes will be lost.',
    okText: 'Ok',
    cancelText: 'Cancel',
    onOk: () => {
      setIsOpenForm(false);
      setIsGenerate(false);
      setDataReport?.(null);
    },
  });
};

export const itemToOptionReportItem = (item: Item) => ({
  ...item,
  label: (
    <div>
      {item.label}
      {getParentsLabelReportItem(item.parents)}
    </div>
  ),
});
const getParentsLabelReportItem = (parents: Item[]) => (
  <span className='xm-item-option-detail'>{parents?.map((p) => p.label).join('/')}</span>
);

export const optionsArray = (object: unknown) =>
  Object.entries(object).map(([value, label]) => ({ value, label }));
