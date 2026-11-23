import { IMetric } from '@dto/architecture.dto';
import { CustomGroup } from '@dto/customGroup.dto';
import { Export } from '@dto/exporter.dto';
import { Form, FormInstance } from 'antd';
import { Dispatch, FC, SetStateAction } from 'react';
import { XmSelect } from 'src/component/select/XmSelect';
import { RuleGroup } from 'src/component/selectItems/XmRuleList';
import { useLatestRequest } from 'src/hook/useLatestRequest';
import { UnitHelper } from 'src/util/UnitHelper';
import { ExportsResponse, getExportsAPI } from '../helpers/ExporterAPI';
import { ClassesArray } from '../interfaces/interfacesForm';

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
}

const ExporterCustomGroupForm: FC<Props> = ({ form, classes, setIsFormEdited, setIsLoadingMetric, setMetric, isLoadingDevices, customGroups }) => {
  const [requestMetrics] = useLatestRequest<ExportsResponse<IMetric[]>>();
  const handleCustomGroup = async (value: string) => {
    setIsFormEdited(true);
    form.setFieldsValue({
      data: {
        metric: undefined,
        metricFilter: undefined,
        properties: undefined,
      },
    });
    const response = await requestMetrics(signal => getExportsAPI<IMetric[]>(
      `/api/custom_group/v1/custom_groups/${value}/metrics`, { signal }), { setLoading: setIsLoadingMetric });
    if (response) setMetric(response.data.map(UnitHelper.metric2detailOption));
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
