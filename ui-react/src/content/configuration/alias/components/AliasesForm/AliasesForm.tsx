import {
  Class,
  Item,
  ItemGroupPreview,
  ItemsResponseDTO,
  LabelsResponseDTO,
  Subsystem,
  SubsystemsResponseDTO,
} from "@dto/architecture.dto";
import { BasicResponseDTO } from "@dto/basicResponse.dto";
import { ItemGroupWithLabels } from "@dto/customGroup.dto";
import { Button, Form, Space } from "antd";
import axios, { AxiosError, AxiosResponse } from "axios";
import { FC, useContext, useEffect, useState } from "react";
import { XmModal } from "src/component/modal/XmModal";
import XmPreviewRuleForm from "src/component/previewRuleForm/XmPreviewRuleForm";
import { XmSelect } from "src/component/select/XmSelect";
import XmRule, { defaultRule } from "src/component/selectItems/XmRule";
import { RuleGroup } from "src/component/selectItems/XmRuleList";
import { getClasses } from "src/content/tools/alerting/alertingService";
import { postApi } from "src/util/apiCalls";
import { AliasesContext, Iitem } from "../../Aliases";
import "./AliasesForm.less";

interface OptionsHwtypesResponseDTO extends BasicResponseDTO {
  data: OptionsHwtypes[];
}

interface OptionsHwtypes {
  hw_type: string;
  label: string;
}

interface IAliasesForm extends ItemGroupWithLabels {
  class: string;
  hw_type: string;
  subsystem: string;
  rule: RuleGroup;
}

const layout = {
  labelCol: { span: 6 },
  wrapperCol: { span: 18 },
};

const AliasesForm: FC = () => {
  const { isModalOpen, setIsModalOpen, setAliasesData, maxNumberOfNewItem } =
    useContext(AliasesContext);

  const [form] = Form.useForm<IAliasesForm>();
  const classValue = Form.useWatch("class", form);
  const hwTypeValue = Form.useWatch("hw_type", form);
  const subsystemValue = Form.useWatch("subsystem", form);
  const ruleValues = Form.useWatch<RuleGroup>("rule", form);

  const isHwType = (clVal = classValue) => !(clVal === "san" || clVal === "storage");
  const isSubsystemDisabled = !(!isHwType() || hwTypeValue?.length);

  const [classOptions, setClassOptions] = useState<Class[]>([]);
  const [isLoadingClasses, setIsLoadingClasses] = useState(false);
  const [hwTypeOptions, setHwTypeOptions] = useState<OptionsHwtypes[]>([]);
  const [isLoadingHyTypes, setIsLoadingHyTypes] = useState(false);
  const [subsystemOptions, setSubsystemOptions] = useState<Subsystem[]>([]);
  const [isLoadingSubsystem, setIsLoadingSubsystem] = useState(false);
  const [isLoadingForm, setIsLoadingForm] = useState(false);

  useEffect(() => {
    void getDataClasses();
  }, []);

  useEffect(() => {
    if (ruleValues && Object.keys(ruleValues).length < 2) {
      form.setFieldValue("rule", defaultRule);
    }
  }, [ruleValues]);

  useEffect(() => {
    form.setFieldsValue({
      class: undefined,
      hw_type: undefined,
      subsystem: undefined,
      rule: defaultRule,
    });
  }, [isModalOpen]);

  const getDataClasses = async () => {
    setIsLoadingClasses(true);
    try {
      const response = await getClasses();
      const { data } = response.data;
      setClassOptions(data);
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
    } finally {
      setIsLoadingClasses(false);
    }
  };

  const getDataHwTypes = async (value: string) => {
    try {
      if (isHwType(value)) {
        setIsLoadingHyTypes(true);
        const response = await axios.get<OptionsHwtypesResponseDTO>(
          `/api/architecture/v1/hw_types?active=true&class=${value}`
        );
        const { data } = response.data;
        setHwTypeOptions(data);
      } else {
        setIsLoadingSubsystem(true);
        const response = await axios.get<SubsystemsResponseDTO>(
          `/api/architecture/v1/subsystems?class=${value}&type=aliases`
        );
        const { data } = response.data;
        setSubsystemOptions(data);
      }
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
    } finally {
      setIsLoadingHyTypes(false);
      setIsLoadingSubsystem(false);
    }
  };

  const getDataSubsystem = async (value: string) => {
    try {
      setIsLoadingSubsystem(true);
      const response = await axios.get<SubsystemsResponseDTO>(
        `/api/architecture/v1/hw_types/${value}/subsystems?type=aliases`
      );
      const { data } = response.data;
      setSubsystemOptions(data);
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
    } finally {
      setIsLoadingSubsystem(false);
    }
  };

  const handleCancel = () => {
    setIsModalOpen(false);
    form.resetFields();
  };

  const handleClasses = (value: string) => {
    form.setFieldsValue({
      hw_type: undefined,
      subsystem: undefined,
      ...defaultRule,
    });
    void getDataHwTypes(value);
  };

  const handleHwType = (value: string) => {
    form.setFieldsValue({
      subsystem: undefined,
      ...defaultRule,
    });
    void getDataSubsystem(value);
  };
  const handleSubsystem = () => {
    form.setFieldsValue({
      ...defaultRule,
    });
  };

  const getItemsLabel = async (item_ids: string[]) => {
    try {
      const response = await postApi<AxiosResponse<LabelsResponseDTO>>(
        "/api/architecture/v1/labels",
        {
          item_ids: item_ids,
        }
      );
      return response.data.data;
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
    }
  };

  const filterDuplicates = (
    arr: (Item & {
      alias: string;
      isNew?: boolean;
    })[]
  ) => {
    const uniqueIds = new Set();
    return arr.filter((obj) => {
      if (uniqueIds.has(obj.item_id)) {
        return false;
      } else {
        uniqueIds.add(obj.item_id);
        return true;
      }
    });
  };

  const handleSubmit = async (values: IAliasesForm) => {
    setIsLoadingForm(true);

    if (values?.rule?.items) {
      const objectOfNewLabels = await getItemsLabel(values.rule.items.map((el) => el.item_id));
      const tmpSubsystemLabel = subsystemOptions.find(
        (el) => el.subsystem === values.subsystem
      ).label;
      const newAliases: Iitem[] = values.rule.items
        .filter((obj) => !obj.disabled)
        .map((el, index) => ({
          alias: `New Alias ${maxNumberOfNewItem + index + 1 > 9
            ? maxNumberOfNewItem + index + 1
            : "0" + (maxNumberOfNewItem + index + 1)
            }`,
          subsystem: tmpSubsystemLabel,
          item_id: el.item_id,
          label: objectOfNewLabels[el.item_id],
          isNew: true,
        }));

      setAliasesData((prevData) => filterDuplicates([...prevData, ...newAliases]));
    }

    if (values?.rule?.regex || values?.rule?.tags?.length) {
      const tmpFilterObject: ItemGroupPreview = {
        class: values.class,
        hw_type: values?.hw_type,
        subsystem: values.subsystem,
        regex: values?.rule?.regex,
        tags: values?.rule?.tags?.map(t => t.tag_id),
        parents: (values?.rule?.parents?.items || values?.rule?.parents?.regex) && {
          intersection: values?.rule?.parents?.intersection,
          item_ids: values?.rule?.parents?.items?.map((obj) => obj.item_id),
          regex: values?.rule?.parents?.regex,
        },
        exclude: values?.rule?.exclude && {
          ...values.rule.exclude,
          item_ids: values.rule.exclude.items?.map(i => i.item_id),
          tags: values.rule.exclude.tags?.map(t => t.tag_id)
        }
      };

      const responseItems = await postApi<ItemsResponseDTO, ItemGroupPreview>(
        "/api/architecture/v1/preview?rootParent=true",
        tmpFilterObject
      );

      const { data } = responseItems.data;
      const tmpSubsystemLabel = subsystemOptions.find(
        (el) => el.subsystem === values.subsystem
      ).label;
      const newAliases: Iitem[] = data.map((el, index) => ({
        alias: `New Alias ${maxNumberOfNewItem + index + 1 > 9
          ? maxNumberOfNewItem + index + 1
          : "0" + (maxNumberOfNewItem + index + 1)
          }`,
        subsystem: tmpSubsystemLabel,
        item_id: el.item_id,
        label: el.label,
        isNew: true,
        root_parent: el?.root_parent,
      }));

      setAliasesData((prevData) => filterDuplicates([...prevData, ...newAliases]));
    }

    setIsLoadingForm(false);
    handleCancel();
  };

  return (
    <XmModal
      title={"New  Alias"}
      mask={XmModal.MASK_NOT_CLOSABLE}
      open={isModalOpen}
      onOk={() => form.submit()}
      onCancel={handleCancel}
      width={470}
      footer={false}
    >
      <Form form={form} onFinish={handleSubmit} autoComplete='off' disabled={isLoadingForm}>
        <Form.Item
          {...layout}
          label='Device class'
          name='class'
          rules={[{ required: true, message: "Please select Class!" }]}
        >
          <XmSelect
            placeholder='Select Class'
            options={classOptions.map((obj) => ({ label: obj.label, value: obj.class }))}
            onChange={handleClasses}
            loading={isLoadingClasses}
            disabled={isLoadingClasses}
            showSearch
            allowClear
            ignoreReadonly
          />
        </Form.Item>
        {isHwType() && (
          <Form.Item
            {...layout}
            label='HW Type'
            name='hw_type'
            rules={[{ required: true, message: "Please select HW type!" }]}
          >
            <XmSelect
              placeholder='Select HW Type'
              onChange={handleHwType}
              disabled={!classValue || isLoadingHyTypes}
              loading={isLoadingHyTypes}
              options={hwTypeOptions.map((obj) => ({ label: obj.label, value: obj.hw_type }))}
              showSearch
              allowClear
              ignoreReadonly
            />
          </Form.Item>
        )}
        <Form.Item
          {...layout}
          label='Subsystem'
          name='subsystem'
          rules={[{ required: true, message: "Please select Subsystem!" }]}
        >
          <XmSelect
            placeholder='Select Subsystem'
            onChange={handleSubsystem}
            disabled={isSubsystemDisabled || isLoadingSubsystem}
            loading={isLoadingSubsystem}
            options={subsystemOptions.map((obj) => ({ label: obj.label, value: obj.subsystem }))}
            allowClear
            showSearch
            ignoreReadonly
          />
        </Form.Item>
        <XmRule cls={classValue} hw_type={form.getFieldValue('hw_type')} subsystem={form.getFieldValue('subsystem')} mountPoint={['rule']} />
        <XmPreviewRuleForm />
        <Form.Item className='xm-aliases-form-footer'>
          <Space size={10}>
            <Button htmlType='button' onClick={handleCancel}>
              Cancel
            </Button>
            <Button htmlType='submit' type='primary' loading={isLoadingForm}>
              Add
            </Button>
          </Space>
        </Form.Item>
      </Form>
    </XmModal>
  );
};

export default AliasesForm;
