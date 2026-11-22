/// 3rd party components (ant.design)
import { CopyOutlined, DeleteOutlined, EditOutlined, InfoCircleOutlined, QuestionCircleOutlined } from "@ant-design/icons";
import { Button, Popconfirm } from "antd";
// import { ColumnType } from "antd/es/table";
import { useContext, useState } from "react";
import { XmTableScope } from "src/component/table/XmTable";
import { ColProps, XmTableEntry } from "src/component/table/tableTypes";
/// interfaces
import { StorageGroup } from "@dto/storageGroups.dto";
import ExpandPreview from './ExpandPreview';
/// glob functions & variables
import { GLOB } from "src/util/Glob";
import { act, ContextSG } from "./StorageGroups";
/// CSS
import { XmButton } from "src/component/button/XmButton";
import { XmHelp } from "src/component/help/XmHelp";
import { TextUtil } from "src/util/TextUtil";
import './StorageGroups.less';

interface Props {
  remove: (storage_group_id: string) => void;
}

const SgTable = ({ remove }: Props) => {
  const [tscope] = useState(() => new XmTableScope<StorageGroup>());
  const { storageGroups, loading, dispatch, folders } = useContext(ContextSG);
  const [expandRowKeys, setExpandRowKeys] = useState<string[]>([]);

  const onExpandIconClick = (record: StorageGroup) => () => {
    expandRowKeys.includes(record.storage_group_id) ? setExpandRowKeys([]) : setExpandRowKeys([record.storage_group_id]);
  };

  const openNewForm = () => dispatch({ type: act.formOpen, payload: { formType: "NEW" } });
  const openCopyForm = (sg: StorageGroup) => () => dispatch({ type: act.formOpen, payload: { sg, formType: "NEW" } });
  const openEditForm = (sg: StorageGroup) => () => dispatch({ type: act.formOpen, payload: { sg, formType: "EDIT" } });
  const openDelete = (sg: StorageGroup) => () => dispatch({ type: act.deleteOpen, payload: { sg } });

  const { readonly } = GLOB.userInfo;

  const columns: ColProps<XmTableEntry & StorageGroup>[] = [
    { /// Groupname
      title: "Name",
      dataIndex: "label",
      key: "name",
      sorter: (a: StorageGroup, b: StorageGroup) => a.label.localeCompare(b.label)
    },
    { /// Description
      title: "Description",
      dataIndex: "description",
      key: "description",
      minWidth: "7em",
    },
    { /// Path
      title: "Path",
      dataIndex: "path",
      key: "path",
      sorter: (a: StorageGroup, b: StorageGroup) => a.path.localeCompare(b.path),
      render: (text: string, record: StorageGroup) => (TextUtil.trimMiddle(text, 30)),

    },
    { /// Detail
      title: "Detail",
      key: "detail",
      className: "column-actions column-detail",
      render: (record: StorageGroup) => (
        <Button type="text" className="hover-info" title="Detail" icon={<InfoCircleOutlined />} onClick={onExpandIconClick(record)} />
      ),
    },
    { /// Edit
      title: 'Edit',
      key: "edit",
      className: "column-actions column-edit",
      render: (record: StorageGroup) => (
        <XmButton type="text" className="hover-info" title="Edit" icon={<EditOutlined />} onClick={openEditForm(record)} />
      )
    },
    { /// Copy
      title: 'Copy',
      key: "copy",
      className: "column-actions column-copy",
      render: (record: StorageGroup) => (
        <XmButton type="text" className="hover-info" title="Copy" icon={<CopyOutlined />} onClick={openCopyForm(record)} />
      )
    },
    { /// Delete
      title: 'Delete',
      key: "delete",
      minWidth: "4em",
      className: "column-actions column-delete",
      render: (record: StorageGroup) => (
        <Popconfirm
          title={`Delete ${record.label}`}
          icon={<QuestionCircleOutlined />}
          onConfirm={() => remove(record.storage_group_id)}
          disabled={readonly}
        >
          {(readonly
            ? <XmButton type='text' title="Delete" icon={<DeleteOutlined />} />
            : <Button type="text" className='hover-danger' title="Delete" icon={<DeleteOutlined />} onClick={openDelete(record)} />
          )}
        </Popconfirm>
      )
    },
  ];

  const expandRender = (sg: StorageGroup) => (
    <div className="prewie" >
      <ExpandPreview devices={sg.devices} selectAble={false} showIcon={false} />
    </div>
  );

  return (
    <div className="xm-sg" style={{ position: "relative", width: "min-content" }}>
      <XmButton
        key="add-sg-btn"
        className="sg-btn sg-btn-add"
        onClick={openNewForm}
      >Add Group
      </XmButton>
      <XmHelp href="https://xormon.com/storage-grouping.php" style={{
        top: 10,
        right: 0,
        position: "absolute",
      }} />
      <tscope.XmTable
        key="group-table"
        className="storage-group-table"
        loading={loading}
        columns={columns}
        dataSource={storageGroups.map(group => ({ ...group, key: group.storage_group_id }))}
        expandable={{
          expandedRowKeys: expandRowKeys,
          expandedRowRender: expandRender,
          expandIconColumnIndex: -1, /// hide expander icon
        }}
        pagination={false}
        fillHeight
      />
    </div>
  );
};

export default SgTable;