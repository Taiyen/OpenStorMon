import { ItemsResponseDTO } from '@dto/architecture.dto';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { Card, Spin } from 'antd';
import axios, { AxiosError } from 'axios';
import { FC, useContext, useEffect, useState } from 'react';
import { Log } from 'src/service/log.service';
import { getDataItemsByIdTagsApi } from '../api/TagsApi';
import { TagContext } from '../context/tagContext';
import TagEditForm from './TagEditForm';
import TagEditTable from './TagEditTable';

const TagEditBlock: FC = () => {
  const { itemsData, setItemsData, modalStatus, setSelectedItemKeys } = useContext(TagContext);
  const { tagId, name, tagValId } = modalStatus;

  const [isLoadingItemsData, setIsLoadingItemsData] = useState(false);

  useEffect(() => {
    async function getItemsFormAPI() {
      setIsLoadingItemsData(true);
      try {
        const response = await getDataItemsByIdTagsApi(tagId);
        const { data } = response.data;
        setItemsData(data);
      } catch (error) {
        const axiosError = error as AxiosError<BasicResponseDTO>;
        Log.error(axiosError.response.data.message, axiosError);
      } finally {
        setIsLoadingItemsData(false);
      }
    }
    async function getItemsPropFormAPI() {
      setIsLoadingItemsData(true);
      try {
        const response = await axios.get<ItemsResponseDTO>(
          `/api/tag/v1/items/tag_value_id?tag_value_id=${tagValId}`
        );
        const { data } = response.data;
        setItemsData(data);
      } catch (error) {
        const axiosError = error as AxiosError<BasicResponseDTO>;
        Log.error(axiosError.response.data.message, axiosError);
      } finally {
        setIsLoadingItemsData(false);
      }
    }
    setSelectedItemKeys([]);
    if (name === 'Tag') {
      void getItemsFormAPI();
    }
    if (name === 'Property') {
      void getItemsPropFormAPI();
    }
  }, [tagId]);
  return (
    <Spin
      spinning={isLoadingItemsData}
      style={{ display: 'flex', flexDirection: 'column', minWidth: 909, maxWidth: 1200 }}
    >
      <TagEditForm />
      {itemsData?.length > 0 && (
        <Card style={{ marginTop: 4, width: 'max-content' }}>
          <TagEditTable />
        </Card>
      )}
    </Spin>
  );
};

export default TagEditBlock;
