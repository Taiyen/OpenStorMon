import { PlusOutlined } from '@ant-design/icons';
import { Button, Divider, Popover } from 'antd';
import { FC, useContext, useEffect, useState } from 'react';
import { GLOB } from 'src/util/Glob';
import { FormContext, ReporterContext } from '../context/contextReporter';
import { ISavedReport, IUpdateReportItem } from '../interface/iReporterItemsModal';
import ReporterItemsForm from './ReporterItemsForm/ReporterItemsForm';
import ReporterItemsTable from './ReporterItemsTable';

const ReporterItems: FC = () => {
  const { isFormValidate, setDataItems, isNewItem, setIsNewItem } = useContext(FormContext);
  const { dataReport } = useContext(ReporterContext);
  const [dataItem, setDataItem] = useState<IUpdateReportItem>(null);
  const [isModalItems, setIsModalItems] = useState(false);


  useEffect(() => {
    if (!dataReport)
      return;

    const generateId = (state: ISavedReport) =>
      state?.report_items?.map((e, i) => ({
        ...e,
        id: e?.report_id + i,
        item_ids: e?.items?.map((obj) => obj.item_id),
        parents: e?.parents && (e.parents.items || e.parents.regex || e.parents.tags) ? e?.parents : undefined,
      }));

    setDataItems(generateId(dataReport));
  }, []);

  const { readonly } = GLOB.userInfo;

  return (
    <>
      <Divider
        titlePlacement='left'
        plain
        style={{ marginTop: 0, marginBottom: 0 }}
      >
        {isFormValidate ? (
          <Button
            disabled={readonly}
            type={'link'}
            icon={<PlusOutlined />}
            onClick={() => {
              setIsModalItems(true);
              setIsNewItem(true);
            }}
          >
            Items
          </Button>
        ) : (
          <Popover content='Properties Form  must be validate'>
            <Button
              type={'text'}
              icon={<PlusOutlined />}
              disabled={!isFormValidate}
            >
              Items
            </Button>
          </Popover>
        )}
      </Divider>
      {isModalItems && (
        <ReporterItemsForm
          isModalItems={isModalItems}
          setIsModalItems={setIsModalItems}
          dataItem={dataItem}
          setDataItem={setDataItem}
          isNewItem={isNewItem}
          setIsNewItem={setIsNewItem}
        />
      )}
      <ReporterItemsTable
        setIsModalItems={setIsModalItems}
        setDataItem={setDataItem}
        setIsNewItem={setIsNewItem}
      />
    </>
  );
};

export default ReporterItems;
