import {
  AreaChartOutlined,
  CopyOutlined,
  DeleteOutlined,
  EditOutlined,
  MenuOutlined,
  PicLeftOutlined,
  QuestionCircleOutlined,
} from "@ant-design/icons";
import { REPORT_ITEM_FORMAT } from "@const/reportItem.constants";
import type { DragEndEvent } from "@dnd-kit/core";
import { DndContext } from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Empty, Popconfirm, RowProps, Table, Tooltip } from "antd";
import { ColumnsType } from "antd/es/table";
import {
  CSSProperties,
  Children,
  Dispatch,
  FC,
  ReactElement,
  SetStateAction,
  cloneElement,
  useContext,
  useState
} from "react";
import { ImTable2 } from "react-icons/im";
import { MdOutlineTextFields } from "react-icons/md";
import { GLOB } from 'src/util/Glob';
import { FormContext, ReporterContext } from "../context/contextReporter";
import { FORMAT_ITEMS_LABEL } from "../interface/constants";
import { DataItemsDscr, IUpdateReportItem } from "../interface/iReporterItemsModal";
import ReporterDescriptions from "./ReporterDescriptions/ReporterDescriptions";
import "./ReporterDescriptions/ReporterDescriptions.less";
import ReporterItemsContent from "./ReporterItemsContent";

const Row = ({ children, ...props }: RowProps) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: props["data-row-key"],
  });

  const style: CSSProperties = {
    ...props.style,
    transform: CSS.Transform.toString(transform && { ...transform, scaleY: 1 })?.replace(
      /translate3d\(([^,]+),/,
      "translate3d(0,"
    ),
    transition,
    ...(isDragging ? { position: "relative", zIndex: 10 } : {}),
  };

  return (
    <tr {...props} ref={setNodeRef} style={style} {...attributes}>
      {Children.map(children, (child) => {
        if ((child as ReactElement<any>).key === "sort") {
          return cloneElement(child as ReactElement<any>, {
            children: (
              <MenuOutlined
                className='xm-reporter-table-drag'
                ref={setActivatorNodeRef}
                style={{ touchAction: "none", cursor: "grab" }}
                {...listeners}
              />
            ),
          });
        }
        return child;
      })}
    </tr>
  );
};

const FORMAT_ITEM_ICON = {
  [REPORT_ITEM_FORMAT.table]: <ImTable2 />,
  [REPORT_ITEM_FORMAT.graph]: < AreaChartOutlined />,
  [REPORT_ITEM_FORMAT.predefined]: <PicLeftOutlined />,
  [REPORT_ITEM_FORMAT.text]: <MdOutlineTextFields />,
};

interface Props {
  setIsModalItems: Dispatch<SetStateAction<boolean>>;
  setDataItem: Dispatch<SetStateAction<IUpdateReportItem>>;
  setIsNewItem: Dispatch<SetStateAction<boolean>>;
}

const ReporterItemsTable: FC<Props> = ({ setIsModalItems, setDataItem, setIsNewItem }) => {
  const { dataItems, setDataItems, setDeletedItemsId, handleChangeDataItemsSaveReport } = useContext(FormContext);
  const { setIsGenerate, isLoadingReporterData } = useContext(ReporterContext);

  const [expandedRowKeys, setExpandedRowKeys] = useState<string[]>([]);

  const { readonly } = GLOB.userInfo;

  // TODO disable sort somehow?
  const columns: ColumnsType<IUpdateReportItem> = [
    {
      title: "Sort",
      key: "sort",
      width: 50,
      align: "center",
    },
    {
      title: "Format",
      dataIndex: "format",
      width: 50,
      align: "center",
      render: (value: string) => (
        <Tooltip title={FORMAT_ITEMS_LABEL[value]}>
          {FORMAT_ITEM_ICON[value]}
        </Tooltip>
      ),
    },
    //for checking indx
    // {
    //   title: "INDX",
    //   dataIndex: "item_index",
    //   width: "10%",
    //   align: "center",
    // },
    {
      title: "Content",
      render: (obj: IUpdateReportItem) => {
        return <ReporterItemsContent obj={obj} />;
      },
    },
    {
      title: "Edit",
      dataIndex: "edit",
      width: 50,
      align: "center",
      render: (_, record) => {
        if (readonly) {
          return <EditOutlined disabled style={{ fontSize: "15px" }} />;
        }
        return <a>
          <EditOutlined
            style={{ fontSize: "15px" }}
            onClick={() => {
              setIsModalItems(true);
              setDataItem(record);
              setIsNewItem(false);
            }}
          />
        </a>;
      }
      ,
    },
    {
      title: "Clone",
      dataIndex: "clone",
      width: 50,
      align: "center",
      render: (_, record) => readonly
        ? (<CopyOutlined style={{ fontSize: "14px" }} disabled />)
        : (
          <a>
            <CopyOutlined style={{ fontSize: "14px" }} onClick={() => cloneItem(record)} />
          </a>
        ),
    },
    {
      title: "Delete",
      dataIndex: "delete",
      width: 50,
      align: "center",
      render: (_, record) =>
        readonly
          ? (<DeleteOutlined style={{ fontSize: "14px" }} disabled />)
          : (dataItems.length >= 1 ? (
            <Popconfirm
              title='Delete?'
              onConfirm={() => deleteItem(record)}
              icon={<QuestionCircleOutlined style={{ color: "red" }} />}
            >
              <a>
                <DeleteOutlined style={{ fontSize: "14px" }} className='hover-danger' />
              </a>
            </Popconfirm>
          ) : null),
    },
  ];

  const cloneItem = (obj: IUpdateReportItem) => {
    const tmpObj: IUpdateReportItem = JSON.parse(JSON.stringify(obj));
    delete tmpObj.report_item_id;

    //Add Item after cloned Item
    setDataItems((state) => {
      const tmp: IUpdateReportItem[] = [
        ...state.map((element) => {
          if (element.item_index > obj.item_index) {
            return { ...element, item_index: element.item_index + 1 };
          }
          return element;
        }),
        {
          ...tmpObj,
          id: Date.now() + Math.random() + "",
          item_index: tmpObj.item_index + 1,
        },
      ].sort((a, b) => a.item_index - b.item_index);

      handleChangeDataItemsSaveReport(tmp);
      return tmp;
    });

    setIsGenerate(true);
  };

  const deleteItem = (object: IUpdateReportItem) => {
    const { id, item_index } = object;
    if (!Number(id)) {
      setDeletedItemsId((state) => [...state, id]);
    }
    const tmpArray = dataItems.filter((item) => item.id !== id);
    if (dataItems.length > 1) {
      for (let i = item_index; i < tmpArray.length; i++) {
        tmpArray[i].item_index -= 1;
      }
    }

    handleChangeDataItemsSaveReport(tmpArray);
    setDataItems(tmpArray);
    setIsGenerate(true);
  };

  const onDragStart = ({ active, over }: DragEndEvent) => {
    if (readonly) return;
    setExpandedRowKeys([]);
  };
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (readonly) return;
    if (active.id !== over?.id) {
      setIsGenerate(true);
      setDataItems((previous) => {
        const activeIndex = previous.findIndex((i) => i.id === active.id);
        const overIndex = previous.findIndex((i) => i.id === over?.id);
        const tmp: IUpdateReportItem[] = arrayMove(previous, activeIndex, overIndex).map((el, i) => ({
          ...el,
          item_index: i,
        }));

        handleChangeDataItemsSaveReport(tmp);
        return tmp;
      });
    }
  };

  const handleExpand = (expanded: boolean, record: IUpdateReportItem) => {
    if (expanded) {
      setExpandedRowKeys(prevState => ([...prevState, record.id]));
    } else {
      setExpandedRowKeys(prevState => (prevState.filter(id => id !== record.id)));
    }
  };

  return (
    <>
      {dataItems?.length > 0 ? (
        <DndContext onDragEnd={onDragEnd} onDragStart={onDragStart}>
          <SortableContext
            items={dataItems?.map((i) => i.id)}
            strategy={verticalListSortingStrategy}
          >
            <Table
              loading={isLoadingReporterData}
              bordered
              pagination={false}
              size='small'
              dataSource={dataItems}
              components={{
                body: {
                  row: Row,
                },
              }}
              columns={columns}
              rowKey={(record) => record.id}
              expandable={{
                expandedRowRender: (record: IUpdateReportItem | DataItemsDscr) => (
                  <ReporterDescriptions objectDscr={record as DataItemsDscr} />
                ),
                onExpand: (expanded: boolean, record: IUpdateReportItem | DataItemsDscr) => handleExpand(expanded, record),
                expandedRowKeys: expandedRowKeys
              }}
            />
          </SortableContext>
        </DndContext>
      ) : (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />
      )}
    </>
  );
};

export default ReporterItemsTable;
