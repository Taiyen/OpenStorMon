import { LeftOutlined } from '@ant-design/icons';
import { Item, Subsystem, SubsystemsResponseDTO } from '@dto/architecture.dto';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { Button, TabsProps } from 'antd';
import axios, { AxiosError } from 'axios';
import { FC, useEffect, useState } from 'react';
import { XmHelp } from 'src/component/help/XmHelp';
import XmTabsSticky from 'src/component/stickyTab/XmTabsSticky';
import { useAbortController } from 'src/hook/useAbortController';
import { Log } from 'src/service/log.service';
import { getApi } from 'src/util/apiCalls';
import { GLOB } from 'src/util/Glob';
import { confirmExit } from 'src/hook/usePrompt';
import { getDataTagsApi } from './api/TagsApi';
import TagEditBlock from './components/TagEditBlock';
import TagModalForm from './components/TagModalForm';
import TagTable from './components/TagTable';
import { IModalStatus, TagContext } from './context/tagContext';
import { UNSAVED_TAG_MESSAGE } from './helpers/functions';
import { PendingDynamicRule, TagRow, TagValueRule, TagValues } from './interfaces/interface';

const Tags: FC = () => {
  const { isAdmin, isManager, readonly } = GLOB.userInfo;
  const isUserAdminGroup = !readonly && (isAdmin || isManager);
  const [dataTags, setDataTags] = useState<TagRow[]>([]);
  const [tmpTableDscrpValuesForValidation, setTmpTableDscrpValuesForValidation] = useState<
    TagValues[]
  >([]);
  const [expandRowKeys, setExpandRowKeys] = useState<string[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isModalValueOpen, setIsModalValueOpen] = useState(false);
  const [modalStatus, setModalStatus] = useState<IModalStatus>({
    name: 'Tag',
    isEdit: false,
    value: '',
    includeSelf: true,
  });

  const [subsystems, setSubsystems] = useState<Subsystem[]>([]);
  const { signal } = useAbortController();

  useEffect(() => {
    const getSubsystems = async () => {
      try {
        const response = await getApi<SubsystemsResponseDTO>('/api/architecture/v1/subsystems', signal);
        const { data } = response.data;
        setSubsystems(data);
      } catch (error) {
        if (axios.isCancel(error)) return;
        const axiosError = error as AxiosError<BasicResponseDTO>;
        Log.error(axiosError.response?.data?.message ?? axiosError.message, axiosError);
      }
    };
    void getSubsystems();
  }, [signal]);

  const [wasEditTag, setWasEditTag] = useState(false);

  const { isEdit, name, value } = modalStatus;
  const isEditTag = (name === 'Tag' || name === 'Property') && isEdit && value;
  const isTag = isEditTag && modalStatus.name === 'Tag';
  const isCategory = isEditTag && modalStatus.name === 'Category';
  const isProperty = isEditTag && modalStatus.name === 'Property';

  const [labelTag, setLabelTag] = useState('');
  const [itemsData, setItemsData] = useState<Item[]>([]);
  const [selectedItemKeys, setSelectedItemKeys] = useState<string[]>([]);
  const [dynamicRules, setDynamicRules] = useState<TagValueRule[]>([]);
  const [pendingRules, setPendingRules] = useState<PendingDynamicRule[]>([]);
  const [removedRuleIds, setRemovedRuleIds] = useState<string[]>([]);

  useEffect(() => {
    void getDataTags();
  }, []);

  const getDataTags = async () => {
    try {
      setIsLoadingData(true);
      const response = await getDataTagsApi({ signal });
      setDataTags(() => response.data.data);
    } catch (error) {
      if (axios.isCancel(error)) return;
      const axiosError = error as AxiosError<BasicResponseDTO>;
      Log.error(axiosError.response.data.message, axiosError);
    } finally {
      setIsLoadingData(false);
    }
  };

  const onCreateTagOrCategory = (value: 'Tag' | 'Property' | 'Category') => {
    setIsModalOpen(true);
    setModalStatus({
      name: name,
      isEdit: false,
      value: null,
      hasValues: false,
      includeSelf: value === 'Tag' ? true : false,
      tagId: '',
    });
  };

  const resetTagDetail = () => {
    setItemsData([]);
    setDynamicRules([]);
    setPendingRules([]);
    setRemovedRuleIds([]);
  };

  const confirmLeaveEdit =async (): Promise<boolean> => !wasEditTag || await confirmExit(UNSAVED_TAG_MESSAGE);

  const handleTagTabs = (key: string) => {
    if (wasEditTag) {
      return;
    }
    const isTag = key === 'tags' ? true : false;
    setModalStatus({
      name: isTag ? 'Tag' : 'Category',
      isEdit: false,
      value: '',
      includeSelf: isTag,
    });
  };

  const items: TabsProps['items'] = [
    ...(!(isCategory || isProperty)
      ? [{
        key: 'tags',
        label: isTag ? (
          <div
            onClick={async () => {
              if (!(await confirmLeaveEdit())) return;
              setModalStatus({
                name: 'Tag',
                isEdit: false,
                value: '',
                hasValues: false,
                includeSelf: true,
                tagId: '',
              });
              setWasEditTag(false);
            }}
          >
            <LeftOutlined />
            <span>Tags</span>
          </div>
        ) : isCategory ? undefined : (
          'Tags'
        ),
        children: !isEditTag ? (
          <div style={{ display: 'flex', flexDirection: 'column', width: 'fit-content' }}>
            <div style={{ display: 'flex', alignItems: 'center' }}>
              <Button
                onClick={() => onCreateTagOrCategory('Tag')}
                style={{ margin: '4px 0', width: 'min-content' }}
                disabled={!isUserAdminGroup}
              >
                New Tag
              </Button>
              <XmHelp
                href='https://xormon.com/tagging.php'
                title='Online documentation'
                style={{ marginLeft: 'auto' }}
              />
            </div>
            <TagTable
              dataTags={dataTags?.filter((obj) => obj.include_self)}
              isLoadingData={isLoadingData}
            />
          </div>
        ) : (
          <TagEditBlock />
        ),
      }]
      : []),
    {
      key: 'category',
      label: isCategory || isProperty ? (
        <div
          onClick={async () => {
            if (!(await confirmLeaveEdit())) return;
            setModalStatus({
              name: 'Category',
              isEdit: false,
              value: '',
              hasValues: false,
              includeSelf: false,
              tagId: '',
            });
            setWasEditTag(false);
          }}
        >
          <LeftOutlined />
          <span>Categories</span>
        </div>
      ) : isTag ? undefined : (
        'Categories'
      ),
      children: !isEditTag ? (
        <div style={{ display: 'flex', flexDirection: 'column', width: 'fit-content' }}>
          <div style={{ display: 'flex', alignItems: 'center' }}>
            <Button
              disabled={!isUserAdminGroup}
              onClick={() => onCreateTagOrCategory('Category')}
              style={{ margin: '4px 0', width: 'min-content' }}
            >
              New Category
            </Button>
            <XmHelp
              href='https://xormon.com/tagging.php'
              title='Online documentation'
              style={{ marginLeft: 'auto' }}
            />
          </div>
          <TagTable
            dataTags={dataTags?.filter((obj) => !obj.include_self)}
            isLoadingData={isLoadingData}
          />
        </div>
      ) : (
        <TagEditBlock />
      ),
    },
  ];

  return (
    <TagContext.Provider
      value={{
        dataTags,
        isModalValueOpen,
        setIsModalValueOpen,
        labelTag,
        setLabelTag,
        getDataTags,
        modalStatus,
        setModalStatus,
        tableDscrpValuesForValidation: tmpTableDscrpValuesForValidation,
        setTmpTableDscrpValuesForValidation,
        expandRowKeys,
        setExpandRowKeys,
        itemsData,
        setItemsData,
        wasEditTag,
        setWasEditTag,
        isModalOpen,
        setIsModalOpen,
        subsystems,
        isUserAdminGroup,
        selectedItemKeys,
        setSelectedItemKeys,
        resetTagDetail,
        dynamicRules,
        setDynamicRules,
        pendingRules,
        setPendingRules,
        removedRuleIds,
        setRemovedRuleIds,
      }}
    >
      <XmTabsSticky defaultActiveKey='tags' onTabClick={(key) => handleTagTabs(key)} items={items} />
      {!isEditTag && (
        <TagModalForm isModalOpen={isModalOpen} setIsModalOpen={setIsModalOpen} />
      )}
    </TagContext.Provider>
  );
};

export default Tags;
