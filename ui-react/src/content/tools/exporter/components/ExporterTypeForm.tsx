import { EXPORT_TYPE } from '@const/exporter.constants';
import { HwTypeKeysResponseDTO } from "@dto//architecture.dto";
import { Export, ExportType } from '@dto/exporter.dto';
import { Form, FormInstance } from 'antd';
import { Dispatch, FC, SetStateAction } from 'react';
import { XmSelect } from 'src/component/select/XmSelect';
import { defaultRule } from 'src/component/selectItems/XmRule';
import { RuleGroup } from 'src/component/selectItems/XmRuleList';
import { useLatestRequest } from 'src/hook/useLatestRequest';
import { getApi } from 'src/util/apiCalls';
import { API_URL } from "../../../../data/Api";
import { getExportsAPI } from '../helpers/ExporterAPI';
import { ClassesArray, SubsystemsArray } from '../interfaces/interfacesForm';

interface Props {
  form: FormInstance<Export & {
    rule: RuleGroup;
  }>;
  formatValue: string;
  setIsFormEdited: Dispatch<SetStateAction<boolean>>;
  setIsFilter: Dispatch<SetStateAction<boolean>>;
  setIsLoadingClasses: Dispatch<SetStateAction<boolean>>;
  setClasses: Dispatch<SetStateAction<ClassesArray[]>>;
  setSubsystems: Dispatch<SetStateAction<SubsystemsArray[]>>;
  setLimit5minIntervals: Dispatch<SetStateAction<string[]>>;
}
const options = [
  { value: EXPORT_TYPE.timeseries, label: 'Timeseries' },
  { value: EXPORT_TYPE.mapping, label: 'Mapping' },
  { value: EXPORT_TYPE.configuration, label: 'Configuration' }
];
const ExporterTypeForm: FC<Props> = ({ form, formatValue, setIsFormEdited, setClasses, setIsFilter, setIsLoadingClasses, setSubsystems, setLimit5minIntervals }) => {
  const [requestType] = useLatestRequest<void>();

  const handleType = async (value: ExportType) => {
    setIsFormEdited(true);
    form.setFieldsValue({
      class: undefined,
      hw_type: undefined,
      subsystem: undefined,
      data: {
        metric: undefined,
        metricFilter: undefined,
        properties: undefined,
      },
      rule: defaultRule,
    });
    if (value === EXPORT_TYPE.mapping) {
      form.setFieldValue("class", "storage");
    }

    const fetch5MinIntervals = async (signal: AbortSignal) => {
      const hw_types = await getApi<HwTypeKeysResponseDTO>(`${API_URL.ARCHITECTURE}/intervals/5min`, signal);
      setLimit5minIntervals(hw_types.data.data);
    };

    setIsFilter(false);

    if (value) {
      await requestType(async signal => {
        const responseClassData = await getExportsAPI<ClassesArray[]>(
          "/api/architecture/v1/classes?active=true", { signal }
        );
        const classesData = responseClassData.data;
        setClasses([{ label: "Custom Group", class: "custom_groups" }, ...classesData]);
        setIsFilter(false);

        await fetch5MinIntervals(signal);

        if (value === EXPORT_TYPE.mapping) {
          const responseSubsystem = await getExportsAPI<SubsystemsArray[]>(
            `/api/architecture/v1/subsystems?class=storage&type=mapping&active=true&tool=exporter`, { signal }
          );
          const subsystemsData = responseSubsystem.data;
          setSubsystems(subsystemsData);
        }
      }, { setLoading: setIsLoadingClasses });
    }
  };

  return (
    <Form.Item
      label='Type'
      name='type'
      rules={[{ required: true, message: "Please select Type!" }]}
    >
      <XmSelect
        placeholder='Select type'
        allowClear
        onChange={handleType}
        disabled={!formatValue?.length}
        options={options}
      />
    </Form.Item>
  );
};

export default ExporterTypeForm;
