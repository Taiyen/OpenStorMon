import { DeleteOutlined, QuestionCircleOutlined } from '@ant-design/icons';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { CreateTag } from '@dto/tag.dto';
import { TagValueItemsResponseDTO } from '@dto/tagValueItem.dto';
import { Button, Form, Input, Popconfirm, Space, Spin, Typography } from 'antd';
import { AxiosError } from 'axios';
import { FC, useContext, useEffect, useState } from 'react';
import { isValidateWhiteSpace } from 'src/content/configuration/userManagement/groups/helpers/functions';
import { useSearchStore } from 'src/content/search';
import { Log } from 'src/service/log.service';
import { postApi } from 'src/util/apiCalls';
import { deleteTagApi, deleteValueTagApi, editTagApi, editValueTagApi } from '../api/TagsApi';
import { TagContext } from '../context/tagContext';
import { isValidateTagLabel, isValidTitleTag } from '../helpers/functions';
import { TagLabel, TagValues } from '../interfaces/interface';
import TagFormItemModal from './TagFormItemModal';

const { Text } = Typography;

const layout = {
  labelCol: { span: 5 },
  wrapperCol: { span: 14 },
};
const tailLayout = {
  wrapperCol: { offset: 5 },
};

const isValidateTagValueLabel = (value: string, state: TagValues[]): boolean => {
  return state.some((element) => element.value === value);
};

const TagEditForm: FC = () => {
  const {
    labelTag,
    modalStatus,
    getDataTags,
    setModalStatus,
    dataTags,
    setExpandRowKeys,
    itemsData,
    wasEditTag,
    setWasEditTag,
    tableDscrpValuesForValidation,
    isUserAdminGroup,
    selectedItemKeys,
    setSelectedItemKeys,
    setItemsData,
  } = useContext(TagContext);
  const hasSelection = selectedItemKeys.length > 0;

  const deleteSelectedItems = () => {
    setWasEditTag(true);
    const newData = itemsData.filter((obj) => !selectedItemKeys.includes(obj.item_id));
    setItemsData(newData);
    setSelectedItemKeys([]);
  };
  const refreshTagsData = useSearchStore(s => s.refreshTagsData);

  const { name, value, hasValues, includeSelf, tagId, tagValId } = modalStatus;

  const [loadingData, setLoadingData] = useState(false);
  const [openPopconfirm, setOpenPopconfirm] = useState(false);
  const [confirmLoading, setConfirmLoading] = useState(false);
  //modal State
  const [isModalOpen, setIsModalOpen] = useState(false);

  const [form] = Form.useForm<CreateTag>();

  useEffect(() => {
    form.setFieldsValue({ label: value, include_self: includeSelf });
  }, [value, hasValues, includeSelf, form]);

  const onFinish = async (values: TagLabel) => {
    const label = values.label?.trim();
    setLoadingData(true);
    try {
      if (name === 'Tag') {
        await handleTagEditAPI(label);
      } else if (name === 'Property') {
        await handlePropertyEditAPI(label);
      }
      Log.success('Operation completed successfully');
      setWasEditTag(false);
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      Log.error(axiosError.response?.data?.message || 'An error occurred', axiosError);
    } finally {
      setLoadingData(false);
    }
  };

  const handleTagEditAPI = async (label: string) => {
    if (includeSelf) {
      await tagItemsWithTagIdAPI();
    }
    await editTagApi(value, label, includeSelf);
    await getDataTags();
    await refreshTagsData();
    setModalStatus((state) => ({ ...state, value: label }));
  };

  const handlePropertyEditAPI = async (label: string) => {
    await editValueTagApi(value, label, labelTag);
    await tagItemsWithTagValueIdAPI();
  };

  const tagItemsWithTagIdAPI = async () => {
    await postApi<TagValueItemsResponseDTO, { item_ids: string[]; tag_id: string; }>(
      '/api/tag/v1/value/items/tag_id',
      {
        tag_id: tagId,
        item_ids: itemsData.map((obj) => obj.item_id),
      }
    );
  };

  const tagItemsWithTagValueIdAPI = async () => {
    await postApi<TagValueItemsResponseDTO, { item_ids: string[]; tag_value_id: string; }>(
      '/api/tag/v1/value/items',
      {
        tag_value_id: tagValId,
        item_ids: itemsData?.map((obj) => obj.item_id),
      }
    );
  };

  const deleteTag = async () => {
    async function delTag() {
      try {
        const response = await deleteTagApi(labelTag);
        Log.success(response.data.message);
      } catch (error) {
        const axiosError = error as AxiosError<BasicResponseDTO>;
        Log.error(axiosError.response?.data?.message ?? axiosError.message, axiosError);
      } finally {
        setExpandRowKeys((prevState) =>
          prevState.filter((str) => str !== dataTags.find((obj) => obj.label === labelTag).tag_id)
        );
        setModalStatus((state) => ({
          ...state,
          name: 'Tag',
          isEdit: false,
          value: null,
          hasValues: false,
          includeSelf: true,
        }));
        await getDataTags();
        await refreshTagsData();
      }
    }
    async function delProperty() {
      try {
        await deleteValueTagApi(value, tagId);
      } catch (error) {
        const axiosError = error as AxiosError<BasicResponseDTO>;
        Log.error(axiosError.response?.data?.message ?? axiosError.message, axiosError);
      } finally {
        setModalStatus((state) => ({
          ...state,
          name: 'Category',
          isEdit: false,
          value: null,
          hasValues: false,
          includeSelf: false,
        }));
        await getDataTags();
        await refreshTagsData();
      }
    }
    if (name === 'Tag') {
      await delTag();
    }
    if (name === 'Property') {
      await delProperty();
    }
  };

  const showPopconfirm = () => {
    setOpenPopconfirm(true);
  };

  const handleOk = async () => {
    setConfirmLoading(true);
    await deleteTag();
    setConfirmLoading(false);
  };

  const handleCancel = () => {
    setOpenPopconfirm(false);
  };

  const handleAddItemModal = () => {
    setIsModalOpen(true);
  };

  const handleInputLabel = () => {
    setWasEditTag(true);
  };

  const handleCancelForm = () => {
    if (hasSelection) {
      setSelectedItemKeys([]);
      return;
    }
    setModalStatus({
      name: name === 'Property' || name === 'Category' ? 'Category' : 'Tag',
      isEdit: false,
      value: '',
      hasValues: false,
      includeSelf: name === 'Property' || name === 'Category' ? false : true,
      tagId: '',
    });
    setWasEditTag(false);
  };

  return (
    <Spin spinning={loadingData}>
      <Form
        {...layout}
        form={form}
        name='edit-tag'
        onFinish={onFinish}
        style={{ marginTop: 10, width: 464 }}
      >
        {name === 'Property' && (
          <Form.Item label='Category'>
            <Text>{labelTag}</Text>
          </Form.Item>
        )}
        <Form.Item
          name='label'
          label={`${name === 'Property' ? 'Tag' : name}  Name`}
          rules={[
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
                        `The name '${trimmedValue}' cannot be used. Please enter another unique name for your ${name === 'Property' ? 'Tag' : name}.`
                      )
                    );
                  }
                }
                if (
                  name === 'Tag' &&
                  labelTag !== trimmedValue &&
                  isValidateTagLabel(trimmedValue, dataTags)
                ) {
                  return Promise.reject(new Error(`Please provide a unique name for your Tag name`));
                }
                if (
                  name === 'Property' &&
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
                return Promise.resolve();
              },
            },
            isValidTitleTag,
            {
              required: true,
              message: `Please provide a unique name for your ${name === 'Property' ? 'Tag' : name
                }!`,
            },
            { type: 'string', min: 0, max: 39 },
          ]}
        >
          <Input
            placeholder={`Enter ${name === 'Property' ? 'Tag' : name} name`}
            onChange={handleInputLabel}
          />
        </Form.Item>
        <Form.Item {...tailLayout}>
          <Space size={5}>
            <Button htmlType='button' onClick={handleCancelForm}>
              Cancel
            </Button>
            {hasSelection ? (
              <Popconfirm
                key='delete-selected'
                title={`Delete ${selectedItemKeys.length} selected items?`}
                icon={<QuestionCircleOutlined style={{ color: '#c00' }} />}
                onConfirm={deleteSelectedItems}
              >
                <Button htmlType='button' icon={<DeleteOutlined />} style={{ color: '#c00', borderColor: '#c00' }}>
                  Delete selected ({selectedItemKeys.length})
                </Button>
              </Popconfirm>
            ) : (
              <>
                <Popconfirm
                  key='delete-single'
                  title={`Delete ${value}?`}
                  open={openPopconfirm}
                  onConfirm={handleOk}
                  okButtonProps={{ loading: confirmLoading }}
                  onCancel={handleCancel}
                  icon={<QuestionCircleOutlined style={{ color: '#c00' }} />}
                >
                  <Button
                    htmlType='button'
                    onClick={showPopconfirm}
                    disabled={!modalStatus?.value || !isUserAdminGroup}
                  >
                    Delete
                  </Button>
                </Popconfirm>
                <Button htmlType='button' onClick={handleAddItemModal} disabled={!isUserAdminGroup}>
                  Add Items
                </Button>
                <Button
                  type='primary'
                  htmlType='submit'
                  loading={loadingData}
                  disabled={!wasEditTag || !isUserAdminGroup}
                >
                  Save
                </Button>
              </>
            )}
          </Space>
        </Form.Item>
      </Form>
      <TagFormItemModal isModalOpen={isModalOpen} setIsModalOpen={setIsModalOpen} />
    </Spin>
  );
};

export default TagEditForm;
