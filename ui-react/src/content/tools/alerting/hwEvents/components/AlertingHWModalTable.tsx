import { Modal } from 'antd';
import { FC, useContext, useState } from 'react';
import { GridScope } from 'src/component/grid/Grid';
import { ColProps, IGridEntry } from "src/component/grid/gridTypes";
import { Expression } from '../interface/typesAPI';
import { AlertingHWContext } from './AlertingHW';

const columns: ColProps<Expression & IGridEntry>[] = [
  {
    title: 'Expression',
    dataIndex: 'label',
    key: 'label',
    render: (_: string, record: Expression) => (
      <span style={{ display: 'flex', justifyContent: 'space-between' }}>
        {record.label}
        <span style={{ color: '#999', marginLeft: 16 }}>{record.className}/{record.hw_type}</span>
      </span>
    ),
  },
];

const AlertingHWModalTable: FC = () => {
  const { modalTableOpen, setModalTableOpen, expressionData, setExpressionData, isLoadingData } = useContext(AlertingHWContext);

  const [gs] = useState(() => new GridScope<Expression>());

  const onCloseModal = () => {
    setModalTableOpen(false);
    setExpressionData([]);
  };

  return (
    <Modal
      width={'min-content'}
      style={{ minWidth: 200 }}
      centered
      open={modalTableOpen}
      onCancel={onCloseModal}
      footer={null}
    >
      <gs.Grid
        className="xm-table-fill"
        loading={isLoadingData}
        dataSource={expressionData}
        columns={columns}
        style={{ paddingTop: 16 }}
        rowKey={(obj) => obj.item_id}
      />
    </Modal>
  );
};

export default AlertingHWModalTable;
