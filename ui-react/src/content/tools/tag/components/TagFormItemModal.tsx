import { Class, Item, ItemGroupPreview, ItemsResponseDTO, LabelsResponseDTO, Subsystem, SubsystemsResponseDTO } from '@dto/architecture.dto';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { ItemGroupWithLabels } from '@dto/customGroup.dto';
import { Button, Form, Space } from 'antd';
import axios, { AxiosError, AxiosResponse } from 'axios';
import { Dispatch, FC, SetStateAction, useContext, useEffect, useState } from 'react';
import { XmModal } from "src/component/modal/XmModal";
import { XmSelect } from 'src/component/select/XmSelect';
import XmRule, { defaultRule } from 'src/component/selectItems/XmRule';
import { RuleGroup } from 'src/component/selectItems/XmRuleList';
import { Log } from 'src/service/log.service';
import { postApi } from 'src/util/apiCalls';
import XmPreviewRuleForm from '../../../../component/previewRuleForm/XmPreviewRuleForm';
import { getClasses } from '../../alerting/alertingService';
import { TagContext } from '../context/tagContext';

interface OptionsHwtypesResponseDTO extends BasicResponseDTO {
  data: OptionsHwtypes[];
}

interface OptionsHwtypes {
  hw_type: string;
  label: string;
}

interface Props {
  isModalOpen: boolean;
  setIsModalOpen: Dispatch<SetStateAction<boolean>>;
}

interface ItemsForm extends ItemGroupWithLabels {
  class: string;
  hw_type: string;
  subsystem: string;
  rule: RuleGroup;
}

const layout = {
  labelCol: { span: 6 },
  wrapperCol: { span: 16 },
};


const TagFormItemModal: FC<Props> = ({ isModalOpen, setIsModalOpen }) => {
  const { setItemsData, setWasEditTag } = useContext(TagContext);

  const [form] = Form.useForm<ItemsForm>();

  const classValue = Form.useWatch('class', form);
  const hwTypeValue = Form.useWatch('hw_type', form);
  const subsystemValue = Form.useWatch('subsystem', form);
  const ruleValues = Form.useWatch<RuleGroup>('rule', form);

  const isHwType = (clVal = classValue) => !(clVal === 'san' || clVal === 'storage');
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

  const getDataClasses = async () => {
    setIsLoadingClasses(true);
    try {
      const response = await getClasses();
      const { data } = response.data;
      setClassOptions(data);
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      Log.error(axiosError.response?.data?.message ?? axiosError.message, axiosError);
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
          `/api/architecture/v1/subsystems?class=${value}&type=tags&active=true`
        );
        const { data } = response.data;
        setSubsystemOptions(data);
      }
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      Log.error(axiosError.response?.data?.message ?? axiosError.message, axiosError);
    } finally {
      setIsLoadingHyTypes(false);
      setIsLoadingSubsystem(false);
    }
  };

  const getDataSubsystem = async (value: string) => {
    try {
      setIsLoadingSubsystem(true);
      const response = await axios.get<SubsystemsResponseDTO>(
        `/api/architecture/v1/hw_types/${value}/subsystems?type=tags`
      );
      const { data } = response.data;
      setSubsystemOptions(data);
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      Log.error(axiosError.response?.data?.message ?? axiosError.message, axiosError);
    } finally {
      setIsLoadingSubsystem(false);
    }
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

  useEffect(() => {
    if (ruleValues && Object.keys(ruleValues).length < 2) {
      form.setFieldValue("rule", defaultRule);
    }
  }, [ruleValues, form]);

  useEffect(() => {
    form.setFieldsValue({
      class: undefined,
      hw_type: undefined,
      subsystem: undefined,
      rule: defaultRule,
    });
  }, [isModalOpen]);

  const handleCloseModal = () => {
    setIsModalOpen(false);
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
      Log.error(axiosError.response?.data?.message ?? axiosError.message, axiosError);
    }
  };

  const filterDuplicates = (
    arr: Item[]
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


  const handleSubmit = async (values: ItemsForm) => {
    setIsLoadingForm(true);

    try {
      if (values?.rule?.items) {
        const objectOfNewLabels = await getItemsLabel(values.rule.items.map((el) => el.item_id));

        const responseItems = await postApi<ItemsResponseDTO, ItemGroupPreview>(
          "/api/architecture/v1/preview?rootParent=true",
          {
            class: values.class,
            hw_type: values?.hw_type,
            subsystem: values.subsystem,
            regex: ['.*'],
            parents: (values?.rule?.parents?.items || values?.rule?.parents?.regex) && {
              intersection: values?.rule?.parents?.intersection,
              item_ids: values?.rule?.parents?.items?.map((obj) => obj.item_id),
              regex: values?.rule?.parents?.regex,
            },
            exclude: values.rule?.exclude && {
              ...values.rule.exclude,
              item_ids: values.rule.exclude.items?.map(i => i.item_id),
              tags: values.rule.exclude.tags?.map(t => t.tag_id)
            }
          }
        );

        const { data } = responseItems.data;
        const classLabel = classOptions.find((opt) => opt.class === values.class)?.label ?? values.class;
        const hwTypeLabel = hwTypeOptions.find((opt) => opt.hw_type === values?.hw_type)?.label;

        const newAliases: Item[] = values.rule.items
          .filter((obj) => !obj.disabled)
          .map((el) => {
            const foundItem = data?.find(obj => obj?.item_id === el?.item_id);
            return {
              subsystem: values.subsystem,
              item_id: el.item_id,
              label: objectOfNewLabels[el.item_id],
              root_parent: foundItem?.root_parent,
              class: values.class,
              hw_type: foundItem?.hw_type ?? values?.hw_type,
              _class: { label: classLabel },
              _hw_type: hwTypeLabel ? { label: hwTypeLabel } : undefined,
            };
          });

        setItemsData((prevData) => filterDuplicates([...prevData, ...newAliases]));
      }

      if (values?.rule?.regex) {
        const tmpFilterObject: ItemGroupPreview = {
          class: values.class,
          hw_type: values?.hw_type,
          regex: values.rule.regex,
          subsystem: values.subsystem,
          parents: (values?.rule?.parents?.items || values?.rule?.parents?.regex) && {
            intersection: values?.rule?.parents?.intersection,
            item_ids: values?.rule?.parents?.items?.map((obj) => obj.item_id),
            regex: values?.rule?.parents?.regex,
          },
          exclude: values.rule.exclude && {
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
        const classLabel = classOptions.find((opt) => opt.class === values.class)?.label ?? values.class;
        const hwTypeLabel = hwTypeOptions.find((opt) => opt.hw_type === values?.hw_type)?.label;

        const newAliases: Item[] = data.map((el) => ({
          subsystem: values.subsystem,
          item_id: el.item_id,
          label: el.label,
          root_parent: el.root_parent,
          class: values.class,
          hw_type: el.hw_type ?? values?.hw_type,
          _class: { label: classLabel },
          _hw_type: hwTypeLabel ? { label: hwTypeLabel } : undefined,
        }));

        setItemsData((prevData) => filterDuplicates([...prevData, ...newAliases]));
      }

      setWasEditTag(true);
      setIsModalOpen(false);
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      Log.error(axiosError.response?.data?.message ?? axiosError.message, axiosError);
    } finally {
      setIsLoadingForm(false);
    }
  };

  return (
    <XmModal
      title={'Add Items'}
      mask={XmModal.MASK_NOT_CLOSABLE}
      open={isModalOpen}
      onOk={() => form.submit()}
      onCancel={handleCloseModal}
      width={470}
      footer={false}
    >
      <Form
        form={form}
        onFinish={handleSubmit}
        autoComplete='off'
        disabled={isLoadingForm}
      >
        <Form.Item
          {...layout}
          label='Device class'
          name='class'
          rules={[{ required: true, message: 'Please select Class!' }]}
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
            rules={[{ required: true, message: 'Please select HW type!' }]}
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
          rules={[{ required: true, message: 'Please select Subsystem!' }]}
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
        <XmRule cls={classValue} hw_type={form.getFieldValue('hw_type')} subsystem={form.getFieldValue('subsystem')} noTagMode mountPoint={['rule']} />
        <XmPreviewRuleForm />
        <Form.Item style={{ display: 'flex', justifyContent: 'end', marginBottom: 0 }}>
          <Space size={10}>
            <Button
              htmlType='button'
              onClick={handleCloseModal}
            >
              Cancel
            </Button>
            <Button
              htmlType='submit'
              type='primary'
              loading={isLoadingForm}
            >
              Add
            </Button>
          </Space>
        </Form.Item>
      </Form>
    </XmModal>
  );
};

export default TagFormItemModal;
