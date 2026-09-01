import { EXPORT_TYPE } from "@const/exporter.constants";
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { Export, ExportType } from '@dto/exporter.dto';
import { Form, FormInstance } from 'antd';
import { AxiosError } from 'axios';
import { Dispatch, FC, SetStateAction } from 'react';
import { XmSelect } from 'src/component/select/XmSelect';
import { defaultRule } from 'src/component/selectItems/XmRule';
import { RuleGroup } from 'src/component/selectItems/XmRuleList';
import { Log } from 'src/service/log.service';
import { getExportsAPI } from '../helpers/ExporterAPI';
import { HwTypesArray, SubsystemsArray } from '../interfaces/interfacesForm';

interface Props {
  form: FormInstance<Export & {
    rule: RuleGroup;
  }>;
  typeValue: ExportType;
  classValue: string;
  hwTypes: HwTypesArray[];
  isLoadingHwType: boolean;
  setIsFormEdited: Dispatch<SetStateAction<boolean>>;
  setIsFilter: Dispatch<SetStateAction<boolean>>;
  setIsLoadingSubsystem: Dispatch<SetStateAction<boolean>>;
  setSubsystems: Dispatch<SetStateAction<SubsystemsArray[]>>;
}

const ExporterHwTypeForm: FC<Props> = ({ form, typeValue, classValue, hwTypes, isLoadingHwType, setIsFormEdited, setIsFilter, setIsLoadingSubsystem, setSubsystems }) => {
  const handleHwType = async (hwTypeValue: string) => {
    setIsFormEdited(true);
    form.setFieldsValue({
      subsystem: undefined,
      data: {
        metric: undefined,
        properties: undefined,
      },
      rule: defaultRule,
    });
    setIsFilter(false);
    if (hwTypeValue) {
      setIsLoadingSubsystem(true);
      const valueURL = typeValue === EXPORT_TYPE.timeseries ? "performance" : typeValue;
      try {
        const response = await getExportsAPI<SubsystemsArray[]>(
          `/api/architecture/v1/hw_types/${hwTypeValue}/subsystems?type=${valueURL}&tool=exporter`
        );
        const subsystemsData = response.data;
        setSubsystems(subsystemsData);
        setIsFilter(false);
      } catch (error) {
        const axiosError = error as AxiosError<BasicResponseDTO>;
        console.error(axiosError);
        Log.error(axiosError.response.data.message, axiosError);
      } finally {
        setIsLoadingSubsystem(false);
      }
    }
  };

  return (
    <Form.Item
      label='HW type'
      name='hw_type'
      rules={[{ required: true, message: "Please select HW type!" }]}
    >
      <XmSelect
        placeholder='Select HW type'
        allowClear
        onChange={handleHwType}
        disabled={!classValue?.length || isLoadingHwType}
        showSearch
        loading={isLoadingHwType}
        options={hwTypes.map((obj) => ({ label: obj.label, value: obj.hw_type }))}
      />
    </Form.Item>
  );
};

export default ExporterHwTypeForm;
