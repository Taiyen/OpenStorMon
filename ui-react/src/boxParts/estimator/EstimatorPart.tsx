import { MIGRATION_MODE, MigrationMode, TARGET_METRIC } from "@const/estimator.constants";
import { ChildItem, EstimatorDestinationNewMachine, EstimatorRequestDestinationExistingServer, EstimatorSourceServer } from "@dto/estimator.dto";
import { Box, EstimatorFormBox, EstimatorRequest, EstimatorResponseDTO, } from "@dto/pageResponse.dto";
import { Button, Card, Form, Input, Radio, Tree } from 'antd';
import { RangePickerProps } from "antd/es/date-picker";
import { Rule } from "antd/es/form";
import { useForm } from "antd/es/form/Form";
import { DataNode } from "antd/es/tree";
import { AxiosError } from "axios";
import dayjs from "dayjs";
import { debounce } from "lodash-es";
import { PropsWithChildren, useRef, useState } from "react";
import { useAppGlobStore } from "src/appGlobalStore";
import { TimeRange } from 'src/component/dataTimePicker/XmDateTimePicker';
import XmRangeDatePicker from 'src/component/dataTimePicker/XmRangeDatePicker';
import { XmSelect } from "src/component/select/XmSelect";
import { CustomFormCompProps } from "src/component/selectItems/comp/Items";
import { ColProps, XmTableEntry, XmTableProps } from "src/component/table/tableTypes";
import { XmTableScope } from "src/component/table/XmTable";
import { resolveBoxComponents } from "src/content/basePage/BoxPage";
import { Log } from "src/service/log.service";
import { postApi } from "src/util/apiCalls";
import { GLOB } from "src/util/Glob";
import './EstimatorPart.less';

const { Search } = Input;

interface Props {
  box: EstimatorFormBox;
}

const EstimatorPart = ({ box: { data: { sources, destination: { newModel: models, existing } } } }: Props) => {
  const [form] = useForm<FormData>();
  const free = useAppGlobStore(s => s.info.backend.free);
  const [responza, setResponza] = useState<Box[]>([]);

  const handleFormFail = () => Log.info('Fill in all required information first.');
  const showFreeModal = (sizingMetric: string) => {
    form.setFieldValue('sizingMetric', TARGET_METRIC.CPU);
    GLOB.app.modal.info({
      title: 'License restriction',
      width: "50em",
      content: <div>
        {sizingMetric} option is not available in the {' '}
        <a href='https://xormon.com/support-ng.php' target='_blank'>
          Free Edition
        </a>
        .
      </div>,
      okText: 'Close'
    });
  };

  const handleValuesChange = (changedValues: Partial<FormData>) => {
    if (changedValues.destination?.type)
      form.setFieldValue(['destination', 'source'], undefined);

    if (free && changedValues.sizingMetric && changedValues.sizingMetric !== TARGET_METRIC.CPU)
      showFreeModal(changedValues.sizingMetric);
  };

  const handleFormFinish = ({ time, powerVersion, ...rest }: FormData) => {
    const payload: EstimatorRequest = {
      ...rest,
      dateRange: {
        start: Math.round(time.start.getTime() / 1000),
        end: Math.round(time.end.getTime() / 1000),
      }
    };

    // security check
    if (free && payload.sizingMetric !== TARGET_METRIC.CPU) {
      showFreeModal(payload.sizingMetric);
      return;
    }

    void postApi<EstimatorResponseDTO, EstimatorRequest>('/api/menu/v1/estimator', payload).then(
      response => setResponza(response.data.data.content),
      (reason: AxiosError) => Log.error('Failed to generate estimate!', reason)
    );
  };

  const handleResetForm = () => {
    form.resetFields();
  };

  return <div className="xm-estimator-container">
    <Form<FormData>
      form={form}
      initialValues={formInitData()}
      onFinish={handleFormFinish}
      onFinishFailed={handleFormFail}
      onValuesChange={handleValuesChange}
      labelCol={{ span: 9 }}
    >
      <Form.Item name='time' label='Time Range' rules={[{ required: true }]} >
        <RangeDataPickerFormItem />
      </Form.Item>
      <Form.Item name='sizingMetric' className="xm-form-item sizing" label='Y-axis'>
        <XmSelect
          style={{ width: '5em' }}
          placeholder='Y-axis'
          options={Object.keys(TARGET_METRIC).map(key => ({ value: TARGET_METRIC[key] }))}
          ignoreReadonly
        />
      </Form.Item>
      <div className="xm-cards-container">
        <Card className="xm-card source"
          title={<span className="xm-side-devider">LPARs for migration</span>}>
          <Form.Item name={['source', 'items']} rules={[makeFormRule<EstimatorSourceServer[]>('No source items selected!', value => !value.length)]}          >
            <SourceTree treeDataSource={sources} />
          </Form.Item>
        </Card>
        <div>
          <Form.Item<FormData>
            noStyle
            shouldUpdate={(prev, now) => prev.destination.type !== now.destination.type || prev.powerVersion !== now.powerVersion}
          >
            {({ getFieldValue }) => {
              const { type } = getFieldValue('destination') as FormData['destination'];
              const powerVersion = getFieldValue('powerVersion') as FormData['powerVersion'];

              return <>
                <Card
                  className={type !== MIGRATION_MODE.newModel || !powerVersion ? 'xm-card-disabled xm-card new-model' : 'xm-card new-model'}
                  title={
                    <>
                      <Form.Item name={['destination', 'type']} >
                        <DestinationRadioBox mode={MIGRATION_MODE.newModel} >Target New Server type</DestinationRadioBox>
                      </Form.Item>
                      <Form.Item
                        name='powerVersion'
                        rules={[makeFormRule<string>('No platform selected!', value => !value && type == MIGRATION_MODE.newModel)]}
                      >
                        <XmSelect
                          placeholder='Platform'
                          style={{ width: 120 }}
                          size="small"
                          options={models.map(model => ({ value: model.powerVersion }))}
                          disabled={type !== MIGRATION_MODE.newModel}
                          ignoreReadonly
                        />
                      </Form.Item>
                    </>
                  }
                >
                  {type === MIGRATION_MODE.newModel &&
                    <Form.Item<FormData> name={['destination', 'source']} rules={[makeFormRule<EstimatorDestinationNewMachine>('No destination selected!', value => !value && type == MIGRATION_MODE.newModel)]}>
                      <TableModels
                        key={powerVersion}
                        dataSource={powerVersion ? sortServerGroup(models.find(model => model.powerVersion === powerVersion).serverGroup) : []}
                      />
                    </Form.Item>
                  }
                </Card>
              </>;
            }}
          </Form.Item>
          <Form.Item<FormData>
            noStyle
            shouldUpdate={(prev, now) => prev.destination.type !== now.destination.type}
          >
            {({ getFieldValue }) => {
              const { type } = getFieldValue('destination') as FormData['destination'];

              return <>
                <Card
                  className={type !== MIGRATION_MODE.existing ? 'xm-card-disabled xm-card existing' : 'xm-card existing'}
                  title={<>
                    <Form.Item name={['destination', 'type']} >
                      <DestinationRadioBox mode={MIGRATION_MODE.existing} >Target Existing Server Pool</DestinationRadioBox>
                    </Form.Item>
                  </>}
                >
                  {type === MIGRATION_MODE.existing &&
                    <Form.Item
                      name={['destination', 'source']}
                      rules={[makeFormRule('No destination selected!')]}>
                      <SourceTree treeDataSource={existing} checkAbleMode={'single'} />
                    </Form.Item>
                  }
                </Card>
              </>;
            }}
          </Form.Item>
        </div>
      </div>
      <Button onClick={handleResetForm}>Reset</Button>
      <Button htmlType='submit'>Create report</Button>
    </Form>

    {resolveBoxComponents(responza, null, null)}
  </div>;
};

interface FormData extends Omit<Required<EstimatorRequest>, 'dateRange'> {
  time: TimeRange;
  powerVersion?: string;
};

interface TreeDataNode extends DataNode {
  serverId?: string;
  data: EstimatorSourceServer | ChildItem;
}

const isServerGuard = (obj: EstimatorSourceServer | ChildItem): obj is EstimatorSourceServer => (obj as EstimatorSourceServer).estimatorId !== undefined;
type Item = Pick<EstimatorSourceServer, 'item_id' | 'label' | 'disabled'> & {
  children: ChildItem[];
};

const makeSourceTreeData = (items: Item[], checkAbleMode: CheckAbleMode): TreeDataNode[] => {
  return items.map(server => ({
    key: server.item_id,
    title: server.label,
    disabled: server.disabled,
    checkable: checkAbleMode == 'multiple',
    data: server,
    children: server.children?.map((lpar): TreeDataNode => ({
      key: lpar.item_id,
      title: lpar.label,
      serverId: server.item_id,
      data: lpar,
    }))
  }));
};

const makeFormRule = <T,>(msg: string, isReject?: (value: T) => boolean): Rule => ({
  message: '',
  validator: (_, value: T) => {
    if (isReject ? isReject(value) : !value)
      return Promise.reject(new Error(msg));

    return Promise.resolve();
  },
});

const sortServerGroup = (items: EstimatorDestinationNewMachine[]) => {
  return items.sort((a, b) => GLOB.naturalSort(`${a.serverPlatformModel}-${a.serverType}-${a.processorType}-${a.processorFreq}`, `${b.serverPlatformModel}-${b.serverType}-${b.processorType}-${b.processorFreq}`));
};

const columns: ColProps<EstimatorDestinationNewMachine & XmTableEntry>[] = [
  {
    title: 'Model',
    dataIndex: 'serverPlatformModel',
    key: 'serverPlatformModel',
  },
  {
    title: 'Type',
    dataIndex: 'serverType',
    key: 'serverType',
  },
  {
    title: 'CPU',
    dataIndex: 'processorType',
    key: 'processorType',
  },
  {
    title: 'GHz',
    dataIndex: 'processorFreq',
    key: 'processorFreq',
  },
];

type TableModelsProps = CustomFormCompProps<EstimatorDestinationNewMachine> & XmTableProps<EstimatorDestinationNewMachine & XmTableEntry>;
const TableModels = ({ value: _, onChange, ...rest }: TableModelsProps) => {
  const [tscope] = useState(() => new XmTableScope<EstimatorDestinationNewMachine>());

  const handleTableRowSelect = (_, [selected]: EstimatorDestinationNewMachine[]) => {
    onChange?.(selected);
  };

  return <tscope.XmTable
    {...rest}
    className='xm-table-modals'
    stretch
    scroll={{ y: 300 }}
    columns={columns}
    rowKey={(record: EstimatorDestinationNewMachine) => `${record.serverPlatformModel}-${record.serverType}-${record.processorType}-${record.processorFreq}/${record.versionFix}`}
    pagination={false}
    rowSelection={{
      type: 'radio',
      onChange: handleTableRowSelect
    }}
  />;
};

type DestinationRadioBoxProps = CustomFormCompProps<MigrationMode> & {
  mode: MigrationMode;
};

const DestinationRadioBox = ({ value, onChange, mode, children }: PropsWithChildren<DestinationRadioBoxProps>) => {
  const handleChange = () => {
    onChange?.(mode);
  };

  return <Radio className="xm-side-devider" checked={value === mode} onChange={handleChange} >
    {children}
  </Radio>;
};

type CheckAbleMode = 'single' | 'multiple';

interface SourceTreeProps extends CustomFormCompProps<FormData['source']['items'] | EstimatorRequestDestinationExistingServer> {
  treeDataSource: Item[];
  checkAbleMode?: CheckAbleMode;
}

const SourceTree = ({ onChange, value, treeDataSource, checkAbleMode = 'multiple' }: SourceTreeProps) => {
  const [searchValue, setSearchValue] = useState('');
  const [expandedKeys, setExpandedKeys] = useState<React.Key[]>([]);
  const [searchValuePrev, setSearchValuePrev] = useState('');
  const sourceTreeData = useRef<Record<'search' | 'all', TreeDataNode[]>>({
    all: makeSourceTreeData(treeDataSource, checkAbleMode),
    search: undefined
  });

  if (searchValue !== searchValuePrev) {
    setSearchValuePrev(searchValue);
    function filterNode(node: TreeDataNode): TreeDataNode {
      const includeSubString = node.title.toString().includes(searchValue);
      if (!node.children || includeSubString)
        return node;

      const children = node.children.filter(ch => ch.title.toString().includes(searchValue));
      if (children.length)
        return { ...node, children };
    };

    (() => {
      if (!searchValue.length) {
        sourceTreeData.current = { ...sourceTreeData.current, search: undefined };
        return;
      }

      const newTree: TreeDataNode[] = [];
      const newExpand: React.Key[] = [];
      sourceTreeData.current.all.forEach(server => {
        const filter = filterNode(server);
        if (!filter)
          return;

        newTree.push(filter);
        newExpand.push(server.key);
      });

      setExpandedKeys(newExpand);
      sourceTreeData.current.search = newTree;
    })();
  }

  const handleChangeSearch = ({ target: { value } }: React.ChangeEvent<HTMLInputElement>) => {
    debounce(() => {
      setSearchValue(value);
    }, 400)();
  };

  const handleExpand = (newExpandedKeys: React.Key[]) => {
    setExpandedKeys(newExpandedKeys);
  };

  const handleSelectSource = (_: unknown, { checked, node }: { checked: boolean, node: TreeDataNode; }) => {
    const server = treeDataSource.find(server => server.item_id == node.serverId);
    if (!Array.isArray(value)) {
      if (isServerGuard(server))
        onChange?.({ ...server, children: node.data });

      return;
    }

    const serverInFormData = value.findIndex(server => server.item_id == node.serverId);
    if (checked) {
      if (!node.children) {
        if (serverInFormData < 0 && isServerGuard(server)) {
          onChange?.([...value, { ...server, children: [node.data] }]);
          return;
        }

        const newValue = [...value];
        newValue[serverInFormData] = { ...newValue[serverInFormData], children: [...newValue[serverInFormData].children, node.data] };
        onChange?.(newValue);
        return;
      }

      if (serverInFormData < 0) {
        onChange?.([...value, node.data as EstimatorSourceServer]);
        return;
      }

      const newValue = [...value];
      newValue[serverInFormData] = node.data as EstimatorSourceServer;
      onChange?.(newValue);

      return;
    }

    if (!node.children) {
      const serverInValue = { ...value[serverInFormData] };
      serverInValue.children = serverInValue.children.filter(lpar => lpar.item_id !== node.data.item_id);

      if (serverInValue.children.length) {
        const newValue = [...value];
        newValue[serverInFormData] = serverInValue;
        onChange?.(newValue);

        return;
      }

      const newValue = value.filter(server => server.item_id !== serverInValue.item_id);
      onChange?.(newValue);
      return;
    }

    const newValue = value.filter(server => server.item_id !== node.data.item_id);
    onChange?.(newValue);
  };

  const treeData = sourceTreeData.current.search || sourceTreeData.current.all;
  const checkedKeys: string[] = [];
  const halfCheckedKeys: string[] = [];

  if (Array.isArray(value)) {
    value.forEach(server => {
      const treeDataSourceServer = treeDataSource.find(s => s.item_id == server.item_id);
      if (server.children.length === treeDataSourceServer.children.length)
        checkedKeys.push(treeDataSourceServer.item_id);
      else
        halfCheckedKeys.push(treeDataSourceServer.item_id);

      checkedKeys.push(...server.children.map(lpar => lpar.item_id));
    });
  } else if (value?.children) {
    checkedKeys.push(value.children.item_id);
  }

  return <>
    <Search placeholder="Search" onChange={handleChangeSearch} />
    <Tree
      checkable
      selectable={false}
      checkStrictly
      checkedKeys={{ checked: checkedKeys, halfChecked: halfCheckedKeys }}
      onExpand={handleExpand}
      expandedKeys={expandedKeys}
      onCheck={handleSelectSource}
      treeData={treeData}
    />
  </>;
};

// TODO: When merged into develop branch, keep this definition or the one in HostoricalReportPart comp.
const RangeDataPickerFormItem = ({ onChange }: CustomFormCompProps<TimeRange>) => {
  const handleRangeChange: RangePickerProps['onChange'] = (values) => {
    if (!values) {
      onChange?.({ start: undefined, end: undefined });
      return;
    }

    onChange?.({ start: values[0].toDate(), end: values[1].toDate() });
  };

  return <XmRangeDatePicker
    defaultValue={[dayjs(new Date(new Date().getTime() - 604800000)), dayjs()]}
    onChange={handleRangeChange}
  />;
};

const formInitData = (): FormData => ({
  time: { start: new Date(new Date().getTime() - 604800000), end: new Date() },
  sizingMetric: TARGET_METRIC.rPerf,
  powerVersion: undefined,
  source: {
    items: [],
  },
  destination: {
    type: 'newModel',
    source: undefined
  },
});

export default EstimatorPart;