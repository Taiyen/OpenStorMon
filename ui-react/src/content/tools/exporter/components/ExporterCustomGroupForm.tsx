import { IMetric } from '@dto/architecture.dto';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { CustomGroup } from '@dto/customGroup.dto';
import { Export } from '@dto/exporter.dto';
import { UnitPrefix } from '@dto/pageResponse.dto';
import { Unit } from '@dto/subsystemMetricsResponse.dto';
import { Form, FormInstance } from 'antd';
import { AxiosError } from 'axios';
import { Dispatch, FC, SetStateAction } from 'react';
import { XmSelect } from 'src/component/select/XmSelect';
import { RuleGroup } from 'src/component/selectItems/XmRuleList';
import { Log } from 'src/service/log.service';
import { getExportsAPI } from '../helpers/ExporterAPI';
import { ClassesArray, MyIMetric } from '../interfaces/interfacesForm';

interface Props {
  form: FormInstance<Export & {
    rule: RuleGroup;
  }>;
  classes: ClassesArray[];
  customGroups: CustomGroup[];
  isLoadingDevices: boolean;
  setIsFormEdited: Dispatch<SetStateAction<boolean>>;
  setIsLoadingMetric: Dispatch<SetStateAction<boolean>>;
  setMetric: Dispatch<SetStateAction<unknown[]>>;
  metricToOptionExporter: (item: MyIMetric) => {
    label: JSX.Element;
    metric: string;
    longLabel?: string;
    unit: Unit;
    shortcut?: string;
    defaultPrefix?: UnitPrefix;
    defaultPrecision?: number;
    metricType?: string;
    unitLabel?: string;
  };
}

const ExporterCustomGroupForm: FC<Props> = ({ form, classes, setIsFormEdited, setIsLoadingMetric, setMetric, metricToOptionExporter, isLoadingDevices, customGroups }) => {
  const handleCustomGroup = async (value: string) => {
    setIsFormEdited(true);
    setIsLoadingMetric(true);
    form.setFieldsValue({
      data: {
        metric: undefined,
        metricFilter: undefined,
        properties: undefined,
      },
    });
    await getExportsAPI<IMetric[]>(`/api/custom_group/v1/custom_groups/${value}/metrics`)
      .then((response) => {
        const metricsData = response.data;
        setMetric(metricsData.map(metricToOptionExporter));
        setIsLoadingMetric(false);
      })
      .catch((error) => {
        const axiosError = error as AxiosError<BasicResponseDTO>;
        console.error(axiosError);
        Log.error(axiosError.response.data.message, axiosError);
      });
  };

  return (
    <Form.Item
      label='Custom Group'
      name='custom_group_id'
      rules={[{ required: true, message: "Please select Custom Group!" }]}
    >
      <XmSelect
        placeholder='Select Custom Group'
        allowClear
        onChange={handleCustomGroup}
        disabled={!classes.length}
        loading={isLoadingDevices}
        options={customGroups.map((obj) => ({
          label: obj.label,
          value: obj.custom_group_id,
        }))}
      />
    </Form.Item>
  );
};

export default ExporterCustomGroupForm;
