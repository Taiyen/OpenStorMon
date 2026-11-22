import { QuestionCircleOutlined } from '@ant-design/icons';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { CreateTag } from '@dto/tag.dto';
import { TagValueItemsResponseDTO } from '@dto/tagValueItem.dto';
import { Button, Card, Form, Input, Popconfirm, Space } from 'antd';
import { AxiosError } from 'axios';
import { FC, useContext, useEffect, useState } from 'react';
import { SCOPE_LOCK_TAG_TEXT, XmScopeLockTooltip } from 'src/component/scopeLock/XmScopeLock';
import { isValidateWhiteSpace } from 'src/content/configuration/userManagement/groups/helpers/functions';
import { useSearchStore } from 'src/content/search';
import { Log } from 'src/service/log.service';
import { postApi } from 'src/util/apiCalls';
import {
  createRuleByTagIdApi,
  createRuleByTagValueIdApi,
  deleteRuleApi,
  deleteTagApi,
  deleteValueTagApi,
  editTagApi,
  editValueTagApi,
} from '../api/TagsApi';
import { TagContext } from '../context/tagContext';
import { isStaticItem, isValidateTagLabel, isValidTitleTag, UNSAVED_TAG_MESSAGE } from '../helpers/functions';
import { confirmExit } from 'src/hook/usePrompt';
import { DynamicRuleBody, TagLabel, TagValues } from '../interfaces/interface';
import TagFormItemModal from './TagFormItemModal';

const LABEL_WIDTH = 96;

// `contain` keeps a long category name from widening the max-content cards, so it ellipsizes
const CARD_STYLES = { title: { contain: 'inline-size' } } as const;

// Zero-width fields let the button row alone set the form width.
const layout = {
  labelCol: { flex: `${LABEL_WIDTH}px` },
  wrapperCol: { flex: 'auto', style: { width: 0 } },
};
const tailLayout = {
  wrapperCol: { style: { marginInlineStart: LABEL_WIDTH } },
};

const isValidateTagValueLabel = (value: string, state: TagValues[]): boolean => {
  return state.some((element) => element.value === value);
};

interface Props {
  isSaving: boolean;
  onSavingChange: (saving: boolean) => void;
  onReload: (onApplied: () => void) => Promise<boolean>;
}

const TagEditForm: FC<Props> = ({ isSaving, onSavingChange, onReload }) => {
  const {
    labelTag,
    setLabelTag,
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
    pendingRules,
    setPendingRules,
    removedRuleIds,
    setRemovedRuleIds,
    setDynamicRules,
  } = useContext(TagContext);
  const hasSelection = selectedItemKeys.length > 0;
  const refreshTagsData = useSearchStore(s => s.refreshTagsData);

  const { name, value, hasValues, includeSelf, tagId, tagValId } = modalStatus;

  // Renaming and deleting reach items the user does not manage; adding own items stays allowed
  const isScopeLocked = name === 'Tag'
    ? !!tagId && dataTags?.find((tag) => tag.tag_id === tagId)?.nodelete === true
    : !!tagValId && tableDscrpValuesForValidation?.find((tagValue) => tagValue.tag_value_id === tagValId)?.nodelete === true;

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
    onSavingChange(true);
    try {
      // the backend drops posted items that a still-saved rule covers, so deletions go first
      const deleteFailures = await deleteRemovedRules();
      // a still-saved rule would swallow the posted items, so keep local state for a retry
      if (deleteFailures) return;
      if (name === 'Tag') {
        await handleTagEditAPI(label);
      } else if (name === 'Property') {
        await handlePropertyEditAPI(label);
      }
      const { createdKeys, failures } = await createPendingRules();
      const commit = () => {
        setPendingRules((prev) => prev.filter((rule) => !createdKeys.has(rule.key)));
        setWasEditTag(failures > 0);
      };
      if (!(await onReload(commit))) commit();
      if (!failures) Log.success('Operation completed successfully');
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      Log.error(axiosError.response?.data?.message || 'An error occurred', axiosError);
    } finally {
      onSavingChange(false);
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
    setLabelTag(label);
  };

  const createRule = (body: DynamicRuleBody) =>
    name === 'Tag' ? createRuleByTagIdApi(tagId, body) : createRuleByTagValueIdApi(tagValId, body);

  const logRuleError = (result: PromiseSettledResult<unknown>) => {
    if (result.status === 'fulfilled') return;
    const axiosError = result.reason as AxiosError<BasicResponseDTO>;
    Log.error(axiosError.response?.data?.message ?? axiosError.message, axiosError);
  };

  const deleteRemovedRules = async (): Promise<number> => {
    const deletions = await Promise.allSettled(removedRuleIds.map((ruleId) => deleteRuleApi(ruleId)));
    deletions.forEach(logRuleError);
    const deletedIds = new Set(removedRuleIds.filter((_, index) => deletions[index].status === 'fulfilled'));
    // functional updates keep rules removed while the save was running
    setRemovedRuleIds((prev) => prev.filter((ruleId) => !deletedIds.has(ruleId)));
    setDynamicRules((prev) => prev.filter((rule) => !deletedIds.has(rule.tag_value_rule_id)));
    return removedRuleIds.length - deletedIds.size;
  };

  const createPendingRules = async (): Promise<{ createdKeys: ReadonlySet<string>; failures: number }> => {
    const creations: PromiseSettledResult<unknown>[] = [];
    // sequential: the backend duplicate check is not atomic
    for (const rule of pendingRules) {
      creations.push(...(await Promise.allSettled([createRule(rule.body)])));
    }
    creations.forEach(logRuleError);
    const createdKeys = new Set(pendingRules.filter((_, index) => creations[index].status === 'fulfilled').map((rule) => rule.key));
    return { createdKeys, failures: pendingRules.length - createdKeys.size };
  };

  const handlePropertyEditAPI = async (label: string) => {
    await editValueTagApi(value, label, labelTag);
    await tagItemsWithTagValueIdAPI();
  };

  const staticItemIds = (): string[] => itemsData.filter(isStaticItem).map((obj) => obj.item_id);

  const tagItemsWithTagIdAPI = async () => {
    await postApi<TagValueItemsResponseDTO, { item_ids: string[]; tag_id: string; }>(
      '/api/tag/v1/value/items/tag_id',
      {
        tag_id: tagId,
        item_ids: staticItemIds(),
      }
    );
  };

  const tagItemsWithTagValueIdAPI = async () => {
    await postApi<TagValueItemsResponseDTO, { item_ids: string[]; tag_value_id: string; }>(
      '/api/tag/v1/value/items',
      {
        tag_value_id: tagValId,
        item_ids: staticItemIds(),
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
        setWasEditTag(false);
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
        setWasEditTag(false);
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

  const handleCancelForm = async () => {
    if (hasSelection) {
      setSelectedItemKeys([]);
      return;
    }
    if (wasEditTag && !(await confirmExit(UNSAVED_TAG_MESSAGE))) return;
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

  const content = (
    <>
      <Form
        {...layout}
        form={form}
        name='edit-tag'
        onFinish={onFinish}
        style={{ width: 'max-content' }}
      >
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
            disabled={isSaving || isScopeLocked}
            title={isScopeLocked ? SCOPE_LOCK_TAG_TEXT : undefined}
          />
        </Form.Item>
        <Form.Item {...tailLayout} style={{ marginBottom: 0 }}>
          <Space size={5}>
            <Button htmlType='button' onClick={handleCancelForm} disabled={isSaving}>
              Cancel
            </Button>
            {isScopeLocked ? (
              <XmScopeLockTooltip tooltip={SCOPE_LOCK_TAG_TEXT}>
                <Button htmlType='button' disabled>
                  Delete
                </Button>
              </XmScopeLockTooltip>
            ) : (
              <Popconfirm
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
                  disabled={!modalStatus?.value || !isUserAdminGroup || isSaving}
                >
                  Delete
                </Button>
              </Popconfirm>
            )}
            <Button htmlType='button' onClick={handleAddItemModal} disabled={!isUserAdminGroup || isSaving}>
              Add Items
            </Button>
            <Button
              type='primary'
              htmlType='submit'
              loading={isSaving}
              disabled={!wasEditTag || !isUserAdminGroup}
            >
              Save
            </Button>
          </Space>
        </Form.Item>
      </Form>
      <TagFormItemModal isModalOpen={isModalOpen} setIsModalOpen={setIsModalOpen} />
    </>
  );
  return name === 'Property' ? (
    <Card size='small' title={<span title={labelTag}>Category: {labelTag}</span>} styles={CARD_STYLES}>
      {content}
    </Card>
  ) : content;
};

export default TagEditForm;
