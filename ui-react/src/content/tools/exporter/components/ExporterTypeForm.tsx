import { EXPORT_TYPE } from '@const/exporter.constants';
import { HwTypeKeysResponseDTO } from "@dto//architecture.dto";
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { Export, ExportType } from '@dto/exporter.dto';
import { Form, FormInstance } from 'antd';
import axios, { AxiosError } from 'axios';
import { Dispatch, FC, SetStateAction } from 'react';
import { XmSelect } from 'src/component/select/XmSelect';
import { defaultRule } from 'src/component/selectItems/XmRule';
import { RuleGroup } from 'src/component/selectItems/XmRuleList';
import { Log } from 'src/service/log.service';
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

    const fetch5MinIntervals = async () => {
      const hw_types = await axios.get<HwTypeKeysResponseDTO>(`${API_URL.ARCHITECTURE}/intervals/5min`);
      setLimit5minIntervals(hw_types.data.data);
    };

    setIsFilter(false);

    if (value) {
      setIsLoadingClasses(true);
      try {
        const responseClassData = await getExportsAPI<ClassesArray[]>(
          "/api/architecture/v1/classes?active=true"
        );
        const classesData = responseClassData.data;
        setClasses([{ label: "Custom Group", class: "custom_groups" }, ...classesData]);
        setIsFilter(false);

        await fetch5MinIntervals();

        if (value === EXPORT_TYPE.mapping) {
          const responseSubsystem = await getExportsAPI<SubsystemsArray[]>(
            `/api/architecture/v1/subsystems?class=storage&type=mapping&active=true&tool=exporter`
          );
          const subsystemsData = responseSubsystem.data;
          setSubsystems(subsystemsData);
        }
      } catch (error) {
        const axiosError = error as AxiosError<BasicResponseDTO>;
        console.error(axiosError);
        Log.error(axiosError.response.data.message, axiosError);
      } finally {
        setIsLoadingClasses(false);
      }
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
