import { Modal } from 'antd';
import { FC, useContext, useState } from 'react';
import { XmTableScope } from 'src/component/table/XmTable';
import { ColProps, XmTableEntry } from "src/component/table/tableTypes";
import { Expression } from '../interface/typesAPI';
import { AlertingHWContext } from './AlertingHW';

const columns: ColProps<Expression & XmTableEntry>[] = [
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

  const [tscope] = useState(() => new XmTableScope<Expression>());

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
      <tscope.XmTable
        loading={isLoadingData}
        dataSource={expressionData}
        columns={columns}
        style={{ paddingTop: 16 }}
        rowKey={(obj) => obj.item_id}
        scroll={{ y: '70vh' }}
      />
    </Modal>
  );
};

export default AlertingHWModalTable;
