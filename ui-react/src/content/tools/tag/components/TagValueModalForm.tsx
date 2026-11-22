import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { Tag } from '@dto/tag.dto';
import { Button, Form, Input, InputRef, Space } from 'antd';
import { AxiosError } from 'axios';
import { FC, useContext, useEffect, useRef, useState } from 'react';
import { XmModal } from "src/component/modal/XmModal";
import { isValidateWhiteSpace } from 'src/content/configuration/userManagement/groups/helpers/functions';
import { Log } from 'src/service/log.service';
import { createValueTagApi } from '../api/TagsApi';
import { TagContext } from '../context/tagContext';
import { isValidTitleTag } from '../helpers/functions';
import { TagValues } from '../interfaces/interface';

const formLayout = {
  labelCol: { span: 5 },
  wrapperCol: { span: 18 },
};

const buttonsLayout = {
  wrapperCol: { offset: 5, span: 18 },
};

const isValidateTagValueLabel = (value: string, state: TagValues[]): boolean => {
  return state.some((element) => element.value === value);
};

const TagValueModalForm: FC = () => {
  const {
    isModalValueOpen,
    setIsModalValueOpen,
    getDataTags,
    labelTag,
    modalStatus,
    setModalStatus,
    tableDscrpValuesForValidation,
  } = useContext(TagContext);
  const labelInputRef = useRef<InputRef>(null);

  const { isEdit, value, name } = modalStatus;

  const [form] = Form.useForm<Tag>();

  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    form.setFieldValue('label', value);
  }, [isEdit, value, isModalValueOpen, form]);

  const closeModal = () => {
    setIsModalValueOpen(false);
    form.resetFields();
    if (name === 'Property') {
      setModalStatus((state) => ({
        ...state,
        name: 'Category',
      }));
    }
  };

  const onFinish = async (values: Tag) => {
    setIsLoading(true);
    const label = values.label?.trim();

    const createValue = async () => {
      try {
        const response = await createValueTagApi(label, labelTag);
        Log.success(response.data.message);
      } catch (error) {
        const axiosError = error as AxiosError<BasicResponseDTO>;
        Log.error(axiosError.response.data.message, axiosError);
      } finally {
        setIsLoading(false);
        closeModal();
        await getDataTags();
      }
    };
    if (name === 'Property' && !isEdit) {
      await createValue();
    }
  };

  return (
    <XmModal
      title={`New ${name === 'Property' ? 'Tag' : name}`}
      width={400}
      open={isModalValueOpen}
      afterOpenChange={(open) => open && labelInputRef.current?.focus()}
      onOk={() => form.submit()}
      onCancel={closeModal}
      footer={false}
      mask={XmModal.MASK_NOT_CLOSABLE}
    >
      <Form
        {...formLayout}
        form={form}
        initialValues={{ remember: true }}
        onFinish={onFinish}
        autoComplete='off'
      >
        <Form.Item
          label={`${name === 'Property' ? 'Tag' : name}`}
          name='label'
          rules={[
            {
              required: true,
              message: `Please input Label for ${name === 'Property' ? 'Tag' : name}!`,
            },
            {
              validator: (_, inputValue: string) => {
                const trimmedValue = inputValue?.trim();
                if (isValidateWhiteSpace(inputValue)) {
                  return Promise.reject(new Error('Please, no white spaces'));
                }
                if (name === 'Property') {
                  if (trimmedValue === 'self' || trimmedValue?.toLowerCase() === 'all') {
                    return Promise.reject(
                      new Error(
                        `The name '${trimmedValue}' cannot be used. Please enter another unique name for your ${name === 'Property' ? 'Tag' : name
                        }.`
                      )
                    );
                  }
                  if (
                    value !== trimmedValue &&
                    isValidateTagValueLabel(trimmedValue, tableDscrpValuesForValidation)
                  ) {
                    return Promise.reject(
                      new Error(
                        `Please enter another unique name for your ${name === 'Property' ? 'Tag' : name
                        }`
                      )
                    );
                  }
                }
                return Promise.resolve();
              },
            },
            isValidTitleTag,
            { type: 'string', min: 0, max: 39 },
          ]}
        >
          <Input ref={labelInputRef} placeholder={`Enter Label for ${name === 'Property' ? 'Tag' : name}`} allowClear />
        </Form.Item>
        <Form.Item {...buttonsLayout} style={{ textAlign: 'right' }}>
          <Space size={8}>
            <Button onClick={closeModal}>Cancel</Button>
            <Button type='primary' htmlType='submit' loading={isLoading}>
              {`Add ${name === 'Property' ? 'Tag' : name}`}
            </Button>
          </Space>
        </Form.Item>
      </Form>
    </XmModal>
  );
};

export default TagValueModalForm;
