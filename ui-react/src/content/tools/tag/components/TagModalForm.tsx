import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { Tag, TagWithValueIndicator } from '@dto/tag.dto';
import { Button, Form, Input, InputRef, Space } from 'antd';
import { AxiosError } from 'axios';
import { Dispatch, FC, SetStateAction, useContext, useEffect, useRef, useState } from 'react';
import { XmModal } from "src/component/modal/XmModal";
import { SCOPE_LOCK_TAG_TEXT } from 'src/component/scopeLock/XmScopeLock';
import { isValidateWhiteSpace } from 'src/content/configuration/userManagement/groups/helpers/functions';
import { useSearchStore } from 'src/content/search';
import { Log } from 'src/service/log.service';
import { createTagApi, editTagApi } from '../api/TagsApi';
import { TagContext } from '../context/tagContext';
import { isValidateTagLabel, isValidTitleTag } from '../helpers/functions';

interface Props {
  isModalOpen: boolean;
  setIsModalOpen: Dispatch<SetStateAction<boolean>>;
}

const formLayout = {
  labelCol: { span: 7 },
  wrapperCol: { span: 17 },
};

const buttonsLayout = {
  wrapperCol: { offset: 7, span: 17 },
};

const TagModalForm: FC<Props> = ({ isModalOpen, setIsModalOpen }) => {
  const { getDataTags, dataTags, modalStatus, labelTag, isUserAdminGroup } = useContext(TagContext);
  const { includeSelf, name, isEdit, value, tagId } = modalStatus;
  const refreshTagsData = useSearchStore(s => s.refreshTagsData);

  const isScopeLocked = isEdit && !!tagId && dataTags?.find((tag) => tag.tag_id === tagId)?.nodelete === true;

  const [form] = Form.useForm<Tag>();
  const labelInputRef = useRef<InputRef>(null);

  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (isEdit && isModalOpen) {
      form.setFieldValue('label', labelTag);
    }
  }, [isEdit, labelTag, isModalOpen]);

  const closeModalTag = () => {
    setIsModalOpen(false);
    form.resetFields();
  };

  const onFinish = (values: TagWithValueIndicator) => {
    setIsLoading(true);
    const { label } = values;

    const postTagApi = async () => {
      try {
        const response = await createTagApi(label, includeSelf);
        Log.success(response.data.message);
      } catch (error) {
        const axiosError = error as AxiosError<BasicResponseDTO>;
        Log.error(axiosError.response.data.message, axiosError);
      } finally {
        setIsLoading(false);
        closeModalTag();
        await getDataTags();
        await refreshTagsData();
      }
    };
    const putTagApi = async () => {
      try {
        const response = await editTagApi(value, label, false);
        Log.success(response.data.message);
      } catch (error) {
        const axiosError = error as AxiosError<BasicResponseDTO>;
        Log.error(axiosError.response.data.message, axiosError);
      } finally {
        setIsLoading(false);
        closeModalTag();
        await getDataTags();
        await refreshTagsData();
      }
    };
    if (isEdit) {
      void putTagApi();
    } else {
      void postTagApi();
    }
  };

  return (
    <XmModal
      title={`${isEdit ? 'Edit' : 'New'} ${name === 'Property' ? 'Tag' : name}`}
      width={400}
      open={isModalOpen}
      afterOpenChange={(open) => open && labelInputRef.current?.focus()}
      onOk={() => form.submit()}
      onCancel={closeModalTag}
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
          label={name === 'Property' ? 'Tag' : name}
          name='label'
          rules={[
            {
              required: true,
              message: `Please input Label for ${name === 'Property' ? 'Tag' : name}!`,
            },
            {
              validator: (_, value: string) => {
                if (isValidateWhiteSpace(value)) {
                  return Promise.reject(new Error('Please, no white spaces'));
                }
                if (isValidateTagLabel(value, dataTags)) {
                  return Promise.reject(
                    new Error(
                      `Please provide a unique name for your ${name === 'Property' ? 'Tag' : name}`
                    )
                  );
                }
                return Promise.resolve();
              },
            },
            isValidTitleTag,
            { type: 'string', min: 0, max: 39 },
          ]}
        >
          <Input
            ref={labelInputRef}
            placeholder={`Enter Label for ${name === 'Property' ? 'Tag' : name}`}
            allowClear
            disabled={isScopeLocked}
            title={isScopeLocked ? SCOPE_LOCK_TAG_TEXT : undefined}
          />
        </Form.Item>
        <Form.Item {...buttonsLayout} style={{ textAlign: 'right' }}>
          <Space size={8}>
            <Button onClick={closeModalTag}>Cancel</Button>
            <Button
              type='primary'
              htmlType='submit'
              loading={isLoading}
              disabled={!isUserAdminGroup || isScopeLocked}
            >
              {isEdit ? 'Save' : `Create ${name === 'Property' ? 'Tag' : name}`}
            </Button>
          </Space>
        </Form.Item>
      </Form>
    </XmModal>
  );
};

export default TagModalForm;
