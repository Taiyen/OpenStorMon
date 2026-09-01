import { ExporterLimits } from '@const/exporter.constants';
import { Export, Recurrence } from '@dto/exporter.dto';
import { Form, FormInstance } from 'antd';
import dayjs, { Dayjs } from "dayjs";
import { Dispatch, FC, SetStateAction, useEffect, useRef } from 'react';
import { XmSelect } from 'src/component/select/XmSelect';
import { RuleGroup } from 'src/component/selectItems/XmRuleList';


interface Props {
  isMetricsDisabled: string | true;
  setIsFormEdited: Dispatch<SetStateAction<boolean>>;
  granularityPath: string[];
  dateRange?: Dayjs[];
  form: FormInstance<Export & {
    rule: RuleGroup;
  }>;
  granularityValue: string,
  dataRecurrence?: Recurrence;
  is5minOnly?: boolean;
}

const GranularityOptions = {
  [ExporterLimits.LIMIT_1M]: { label: '1 minute', value: '1m' },
  [ExporterLimits.LIMIT_5M]: { label: '5 minutes', value: '5m' },
  [ExporterLimits.LIMIT_1H]: { label: '1 hour', value: '1h' },
  [ExporterLimits.LIMIT_6H]: { label: '6 hours', value: '6h' },
  [ExporterLimits.LIMIT_1D]: { label: '1 day', value: '1d' },
};

const RecurrenceMap = {
  'daily': ExporterLimits.LIMIT_1M,
  'weekly': ExporterLimits.LIMIT_1M,
  'monthly': ExporterLimits.LIMIT_5M,
  'yearly': ExporterLimits.LIMIT_1D,
};

const getGranularityOptions = (start: Dayjs, rule: Recurrence, is5minOnly?: boolean) => {
  const frequency = rule?.freq ? RecurrenceMap[rule?.freq] : null;
  if (frequency) {
    return Object.entries(GranularityOptions).filter(([key]) => {
      return parseInt(key) >= frequency;
    }).map(([key, { label, value }]) => ({
      label,
      value,
    }));
  }
  const difference = start ? -start.diff(dayjs(), 'seconds') : 0;
  const options = Object.entries(GranularityOptions).filter(([key]) => {
    return difference < parseInt(key);
  });
  return options.map(([key, { label, value }]) => ({
    label,
    value,
  })).filter(option => {
    if (is5minOnly) {
      return option.value !== '1m';
    }
    return true;
  });
};

const ExporterGranularityForm: FC<Props> = ({ isMetricsDisabled, setIsFormEdited, granularityPath, dateRange, form, granularityValue, dataRecurrence, is5minOnly }) => {
  const onMetric = () => {
    setIsFormEdited(true);
  };
  const isMountedRef = useRef(false);

  const granularityOptions = getGranularityOptions(dateRange ? dateRange[0] : null, dataRecurrence, is5minOnly);
  useEffect(() => {
    if (!isMountedRef.current) {
      isMountedRef.current = true;
      return;
    }
    if (!granularityValue && granularityOptions.length > 0) {
      form.setFieldsValue({
        ["data"]: {
          ["granularity"]: granularityOptions[0].value
        }
      });
    } else if (granularityValue && !granularityOptions.find(option => option.value === granularityValue)) {
      form.setFieldsValue({
        ["data"]: {
          ["granularity"]: granularityOptions.length > 0 ? granularityOptions[0].value : null
        }
      });
    }
  }, [granularityValue, dateRange, dataRecurrence]);
  return (
    <Form.Item
      label='Granularity:'
      className='xm-exporter-form-label_checkbox'
      name={granularityPath}
    >
      <XmSelect
        disabled={!isMetricsDisabled}
        showSearch
        value={granularityValue}
        options={granularityOptions}
        onChange={onMetric}
      />
    </Form.Item>
  );
};

export default ExporterGranularityForm;
