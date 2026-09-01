import { LeftOutlined } from '@ant-design/icons';
import { Item, Subsystem, SubsystemsResponseDTO } from '@dto/architecture.dto';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { TagWithValueIndicator } from '@dto/tag.dto';
import { Button } from 'antd';
import TabPane from 'antd/es/tabs/TabPane';
import axios, { AxiosError } from 'axios';
import { FC, useEffect, useState } from 'react';
import { XmHelp } from 'src/component/help/XmHelp';
import XmTabsSticky from 'src/component/stickyTab/XmTabsSticky';
import { Log } from 'src/service/log.service';
import { GLOB } from 'src/util/Glob';
import { getDataTagsApi } from './api/TagsApi';
import TagEditBlock from './components/TagEditBlock';
import TagModalForm from './components/TagModalForm';
import TagTable from './components/TagTable';
import { IModalStatus, TagContext } from './context/tagContext';
import { TagValues } from './interfaces/interface';

const Tags: FC = () => {
  const { isAdmin, isManager, readonly } = GLOB.userInfo;
  const isUserAdminGroup = !readonly && (isAdmin || isManager);
  const [dataTags, setDataTags] = useState<TagWithValueIndicator[]>([]);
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

  useEffect(() => {
    const getSubsystems = async () => {
      try {
        const response = await axios.get<SubsystemsResponseDTO>('/api/architecture/v1/subsystems');
        const { data } = response.data;
        setSubsystems(data);
      } catch (error) {
        const axiosError = error as AxiosError<BasicResponseDTO>;
        Log.error(axiosError.response?.data?.message ?? axiosError.message, axiosError);
      }
    };
    void getSubsystems();
  }, []);

  const [wasEditTag, setWasEditTag] = useState(false);

  const { isEdit, name, value } = modalStatus;
  const isEditTag = (name === 'Tag' || name === 'Property') && isEdit && value;
  const isTag = isEditTag && modalStatus.name === 'Tag';
  const isCategory = isEditTag && modalStatus.name === 'Category';
  const isProperty = isEditTag && modalStatus.name === 'Property';

  const [labelTag, setLabelTag] = useState('');
  const [itemsData, setItemsData] = useState<Item[]>([]);
  const [selectedItemKeys, setSelectedItemKeys] = useState<string[]>([]);

  useEffect(() => {
    void getDataTags();
  }, []);

  const getDataTags = async () => {
    try {
      setIsLoadingData(true);
      const response = await getDataTagsApi();
      setDataTags(() => response.data.data);
    } catch (error) {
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
      }}
    >
      <XmTabsSticky defaultActiveKey='tags' onTabClick={(key) => handleTagTabs(key)}>
        {!(isCategory || isProperty) && (
          <TabPane
            tab={
              isTag ? (
                <div
                  onClick={() => {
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
              )
            }
            key='tags'
          >
            {!isEditTag ? (
              <div style={{ display: 'flex', flexDirection: 'column', width: 'fit-content' }}>
                <div>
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
                    style={{ float: 'right' }}
                  />
                </div>
                <TagTable
                  dataTags={dataTags?.filter((obj) => obj.include_self)}
                  isLoadingData={isLoadingData}
                />
              </div>
            ) : (
              <TagEditBlock />
            )}
          </TabPane>
        )}
        <TabPane
          tab={
            isCategory || isProperty ? (
              <div
                onClick={() => {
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
            )
          }
          key='category'
        >
          {!isEditTag ? (
            <div style={{ display: 'flex', flexDirection: 'column', width: 'fit-content' }}>
              <div>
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
                  style={{ float: 'right' }}
                />
              </div>
              <TagTable
                dataTags={dataTags?.filter((obj) => !obj.include_self)}
                isLoadingData={isLoadingData}
              />
            </div>
          ) : (
            <TagEditBlock />
          )}
        </TabPane>
      </XmTabsSticky>
      {!isEditTag && (
        <TagModalForm isModalOpen={isModalOpen} setIsModalOpen={setIsModalOpen} />
      )}
    </TagContext.Provider>
  );
};

export default Tags;
