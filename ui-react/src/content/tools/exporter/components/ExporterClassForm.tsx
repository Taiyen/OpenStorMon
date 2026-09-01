import { EXPORT_TYPE } from '@const/exporter.constants';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { CustomGroup } from '@dto/customGroup.dto';
import { Export, ExportType } from '@dto/exporter.dto';
import { Form, FormInstance } from 'antd';
import { AxiosError } from 'axios';
import { Dispatch, FC, SetStateAction } from 'react';
import { XmSelect } from 'src/component/select/XmSelect';
import { defaultRule } from 'src/component/selectItems/XmRule';
import { RuleGroup } from 'src/component/selectItems/XmRuleList';
import { API_URL } from 'src/data/Api';
import { Log } from 'src/service/log.service';
import { getExportsAPI } from '../helpers/ExporterAPI';
import { ClassesArray, HwTypesArray, SubsystemsArray } from '../interfaces/interfacesForm';

interface Props {
  form: FormInstance<Export & {
    rule: RuleGroup;
  }>;
  typeValue: ExportType;
  classes: ClassesArray[];
  isLoadingClasses: boolean;
  setIsFormEdited: Dispatch<SetStateAction<boolean>>;
  setIsLoadingHwType: Dispatch<SetStateAction<boolean>>;
  setIsLoadingDevices: Dispatch<SetStateAction<boolean>>;
  setSubsystems: Dispatch<SetStateAction<SubsystemsArray[]>>;
  setIsFilter: Dispatch<SetStateAction<boolean>>;
  setCustomGroups: Dispatch<SetStateAction<CustomGroup[]>>;
  setHwTypes: Dispatch<SetStateAction<HwTypesArray[]>>;


}
const ExporterClassForm: FC<Props> = ({ form, typeValue, classes, isLoadingClasses, setIsFormEdited, setIsLoadingHwType, setIsLoadingDevices, setSubsystems, setIsFilter, setCustomGroups, setHwTypes }) => {
  const handleClasses = async (value: string) => {
    setIsFormEdited(true);
    setIsLoadingHwType(true);
    form.setFieldsValue({
      custom_group_id: undefined,
      hw_type: undefined,
      subsystem: undefined,
      data: {
        metric: undefined,
        uuids: undefined,
        properties: undefined,
      },
      rule: defaultRule,
    });

    form.setFieldValue("rule", defaultRule);

    try {
      if (value === "storage" || value === "san") {
        setIsLoadingDevices(true);
        const typeParam = typeValue === EXPORT_TYPE.configuration ? "&type=configuration" : "";
        const response = await getExportsAPI<SubsystemsArray[]>(
          `/api/architecture/v1/subsystems?class=${value}&active=true${typeParam}&tool=exporter`
        );
        setSubsystems(response.data);
        setIsFilter(false);
      } else if (value === "custom_groups") {
        const response = await getExportsAPI<CustomGroup[]>(API_URL.CUSTOM_GROUPS);
        setCustomGroups(response.data);
      } else {
        const response = await getExportsAPI<HwTypesArray[]>(
          `/api/architecture/v1/hw_types?active=true&type=${typeValue}&class=${value}`
        );
        setHwTypes(response.data);
        setIsFilter(false);
      }
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
      Log.error(axiosError.response?.data?.message, axiosError);
    } finally {
      setIsLoadingHwType(false);
      setIsLoadingDevices(false);
    }
  };

  return (
    <Form.Item
      label='Device class'
      name='class'
      rules={[{ required: true, message: "Please select Class!" }]}
    >
      <XmSelect
        placeholder='Select class'
        allowClear
        onChange={handleClasses}
        disabled={!typeValue?.length}
        loading={isLoadingClasses}
        ignoreReadonly
        options={
          typeValue === EXPORT_TYPE.mapping
            ? classes
              .map((obj) => ({ label: obj.label, value: obj.class }))
              .filter((obj) => obj.value === "storage")
            : typeValue === EXPORT_TYPE.configuration
              ? classes
                .map((obj) => ({ label: obj.label, value: obj.class }))
                .filter((obj) => obj.value !== "custom_groups")
              : classes.map((obj) => ({ label: obj.label, value: obj.class }))
        }
      />
    </Form.Item>
  );
};

export default ExporterClassForm;
