import { ClassKey } from '@const/class.constants';
import { ClassesResponseDTO, HwTypesResponseDTO, IHwTypeBase, Subsystem, SubsystemsResponseDTO } from '@dto/architecture.dto';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { CreateCustomGroupDTO, CustomGroup, CustomGroupFolderTree, CustomGroupFoldersResponseDTO, CustomGroupResponseDTO, CustomGroupsResponseDTO, GroupCustomGroupFoldersTreeDTO } from '@dto/customGroup.dto';
import { BodyRowProps } from '@rc-component/table/es/Body/BodyRow';
import { Button, Empty, Form, FormInstance, TabsProps } from 'antd';
import { FormProviderProps } from 'antd/es/form/context';
import { NamePath } from 'antd/es/form/interface';
import axios, { AxiosError, AxiosResponse } from 'axios';
import { Attributes, CSSProperties, PropsWithChildren, ReactElement, createContext, useContext, useEffect, useRef, useState } from 'react';
import { XmHelp } from 'src/component/help/XmHelp';
import { formatRuleDataForApi } from 'src/component/selectItems/XmRule';
import FormSelect, { FormRulesInstance, RuleGroup } from 'src/component/selectItems/XmRuleList';
import { XmSpinner } from 'src/component/spinner/XmSpinner';
import XmTabsSticky from 'src/component/stickyTab/XmTabsSticky';
import { XmTableScope } from 'src/component/table/XmTable';
import { ColProps, XmTableEntry } from "src/component/table/tableTypes";
import { CLASS_ORDER, FoldersContext, FormCg, IndexedCustomGroup, groups2Rules } from "src/content/configuration/cg/cgTypes";
import { subTypes } from 'src/content/configuration/dashboard/graphBuilder/graphBuilderTypes';
import { API_URL } from 'src/data/Api';
import { isClassLPAR, isClassWithHwType } from 'src/data/Class';
import { usePrompt } from 'src/hook/usePrompt';
import { MenuNode } from 'src/model/MenuNode';
import { Log } from 'src/service/log.service';
import { GLOB } from 'src/util/Glob';
import { postApi, putApi } from 'src/util/apiCalls';
import { ACROSS_VALUE, ActionsBts, FolderSelect, HwTypeSelect, LabelInput, PromiseSubs, SubsystemLparSelect, SubsystemSelect } from './Columns';
import { ContextState, CustomFolderContextMenu, MenuDataNode } from './CustomFolderContextMenu';
import { collectFolderIds, findFolder } from '../FolderContextMenuBase';
import './CustomGroups.less';

type ApiData = [
  AxiosResponse<CustomGroupsResponseDTO>,
  AxiosResponse<CustomGroupFoldersResponseDTO>,
  AxiosResponse<GroupCustomGroupFoldersTreeDTO>,
  AxiosResponse<ClassesResponseDTO>,
];

// expand (+) column width, shared with CSS so the expanded row content aligns with the Name column
const EXPAND_COL_WIDTH = 28;

const CgItemsContext = createContext<{ cgs: IndexedCustomGroup[]; }>(undefined);

interface CgExpandState {
  activeRows: string[];
  toggleRow: (rowKey: string) => void;
  expandRow: (rowKey: string) => void;
  colSpan: number;
}
const CgExpandContext = createContext<CgExpandState>(undefined);

function CustomGroups() {
  const [tabs, setTabs] = useState<TabsProps['items']>();
  const [isLoading, setIsLoading] = useState(true);
  const [folders, setFolders] = useState<MenuDataNode[]>();
  const [deletedFolderIds, setDeletedFolderIds] = useState<string[]>([]);
  const contextMenu = useRef<CustomFolderContextMenu>(
    new CustomFolderContextMenu(
      () => ({ folders }),
      ({ folders }: ContextState) => setFolders(folders),
      item => {
        const fresh = findFolder(contextMenu.current.getState().folders, item.key) ?? item;
        setDeletedFolderIds(prev => [...prev, ...collectFolderIds(fresh)]);
      }
    )
  );

  useEffect(() => {
    contextMenu.current.getState = () => ({ folders });
  }, [folders]);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      axios.get<CustomGroupsResponseDTO>('/api/custom_group/v1/custom_groups?skip_acl=true', { signal: controller.signal }),
      axios.get<CustomGroupFoldersResponseDTO>(API_URL.CUSTOM_GROUP + '/folders', { signal: controller.signal }),
      axios.get<GroupCustomGroupFoldersTreeDTO>(API_URL.CUSTOM_GROUP + '/folders/groups', { signal: controller.signal }),
      axios.get<ClassesResponseDTO>(API_URL.ARCHITECTURE + '/classes?active=true&skip_acl=true', { signal: controller.signal }),
    ]).then(
      processData,
      (reason: AxiosError) => Log.error('Failed to get custom groups!', reason)
    ).finally(() => setIsLoading(false));

    function processData([
      { data: { data: cgs } },
      { data: { data: folder } },
      { data: { data: groupFolders } },
      { data: { data: classes } },
    ]: ApiData) {
      function foldersToDataNodes(folders: CustomGroupFolderTree[], parentLabel: string): MenuDataNode[] {
        if (!folders)
          return [];

        const sortedFolders = [...folders].sort((a, b) => a.label.localeCompare(b.label));

        return sortedFolders.map(cgft => {
          const titleFull = (parentLabel || '') + cgft.label;
          const sortedChildren = cgft.children?.length ? [...cgft.children].sort((a, b) => a.label.localeCompare(b.label)) : cgft.children;
          const mdn: MenuDataNode = {
            ...cgft, label: null, key: cgft.custom_group_folder_id, itemId: cgft.custom_group_folder_id, value: cgft.custom_group_folder_id,
            titleText: cgft.label,
            isLeaf: !cgft.children?.length, children: foldersToDataNodes(sortedChildren, titleFull + '/')
          };
          mdn.title = contextMenu.current.createLabel(mdn);
          return mdn;
        });
      }

      const personalFolderMenu = foldersToDataNodes([{ custom_group_folder_id: CustomFolderContextMenu.ROOT, label: '/', children: folder }], '');
      const groupFolderMenu: MenuDataNode[] = groupFolders.map(gcgf => {
        const mdn: MenuDataNode = {
          ...gcgf, key: gcgf.group_id + '', value: gcgf.group_id + '', titleText: gcgf.label,
          children: foldersToDataNodes(gcgf.children, gcgf.label + '/')
        };
        mdn.title = contextMenu.current.createLabel(mdn);
        return mdn;
      });

      setFolders([
        {
          key: MenuNode.GROUPS_DIVIDER_KEY + "-personal", value: MenuNode.GROUPS_DIVIDER_KEY + "-personal", itemId: MenuNode.GROUPS_DIVIDER_KEY + "-personal", disabled: true,
          title: <div>-------------------- Personal Custom Groups -------------------</div>
        },
        ...personalFolderMenu,
        {
          key: MenuNode.GROUPS_DIVIDER_KEY, value: MenuNode.GROUPS_DIVIDER_KEY, itemId: MenuNode.GROUPS_DIVIDER_KEY, disabled: true,
          title: <div>-------------------- Shared Custom Groups -------------------</div>
        },
        ...groupFolderMenu
      ]);
      const initTabs: TabsProps['items'] = [];
      CLASS_ORDER.forEach((c: string) => {
        classes.some(({ label, class: cls }) => {
          if (cls !== c)
            return;

          initTabs.push({
            label,
            key: cls,
            children:
              <CgTable
                key={cls}
                cls={cls}
                items={cgs.filter(cg => cg.class === cls)}
                subsystems={!isClassLPAR(cls) ? subTypes[cls] : undefined}
              />
          });

          return true;
        });
      });

      setTabs(initTabs);
    }

    return () => controller.abort();
  }, []);

  if (isLoading)
    return <XmSpinner />;

  return (
    <FoldersContext.Provider value={{ folders, deletedFolderIds }}>
      <XmTabsSticky
        className='xm-cg xm-form-no-message'
        style={{ overflow: 'visible', '--xm-cg-expand-col-width': `${EXPAND_COL_WIDTH}px` } as CSSProperties}
        items={tabs}
      />
    </FoldersContext.Provider>
  );
}

interface CgTableProps {
  cls: string;
  items: CustomGroup[];
  subsystems?: Subsystem[];
}

interface PromisesSubs {
  promises: Record<string, PromiseSubs>;
  controller: AbortController;
}

function CgTable({ cls, items, subsystems }: CgTableProps) {
  const { folders, deletedFolderIds } = useContext(FoldersContext);
  const [hwTypes, setHwTypes] = useState<IHwTypeBase[]>();
  const [lparSubsystems, setLparSubsystems] = useState<Record<string, Subsystem[]>>();
  const [isLoading, setIsLoading] = useState(() => isClassWithHwType(cls));
  const [isError, setIsError] = useState(false);
  const [cgs, setCgs] = useState<IndexedCustomGroup[]>(items.map((cg, index) => ({ ...cg, index, hw_type: acrossHwType(cg) })).sort((a, b) => GLOB.naturalSort(a.label, b.label)));
  const [tscope] = useState(() => new XmTableScope<IndexedCustomGroup>('plain'));
  const [activeRows, setActiveRows] = useState<string[]>([]);
  const [isLoadingDelete, setIsLoadingDelete] = useState(false);

  const subsPromises = useRef<PromisesSubs>({
    promises: {},
    controller: new AbortController()
  });

  useEffect(() => {
    if (!isClassWithHwType(cls))
      return;

    const controller = new AbortController();
    // a class as hw_type (cross-platform) has no subsystems to fetch
    const usedHwTypes = cgs.map(cg => cg.hw_type).filter(hwType => hwType && !isClassLPAR(hwType)).filter(GLOB.uniqueArrayFilter);

    Promise.all([
      axios.get<HwTypesResponseDTO>(API_URL.ARCHITECTURE + '/hw_types?type=customGroup&active=true', { signal: controller.signal, params: { class: cls } }),
      Promise.all(usedHwTypes.map(hwType => getSubsystems(hwType, controller.signal))),
    ]).then(
      ([{ data: { data: hwTypes } }, subs]) => {
        setHwTypes(hwTypes);
        setLparSubsystems(Object.fromEntries(subs.map(({ data: { data } }, index) => [usedHwTypes[index], data])));
      },
      (reason: AxiosError) => {
        Log.error(`Failed to get hw types and subsystems for class ${cls}`, reason);
        setIsError(true);
      }
    ).finally(() => setIsLoading(false));

    return () => {
      controller.abort();
      subsPromises.current.controller.abort();
    };
  }, []);

  useEffect(() => {
    if (!deletedFolderIds.length)
      return;

    const isDeleted = (cg: IndexedCustomGroup) => cg.custom_group_id && deletedFolderIds.includes(cg.custom_group_folder_id);
    if (!cgs.some(isDeleted))
      return;

    setActiveRows([]);
    setCgs(prev => prev.filter(cg => !isDeleted(cg)).map((cg, index) => ({ ...cg, index })));
  }, [deletedFolderIds]);

  if (isLoading)
    return <XmSpinner />;

  if (isError)
    return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description='Failed to load custom groups' />;

  const handleSaveCg: FormProviderProps['onFormFinish'] = (formIndex, { forms }) => {
    if (formIndex === 'selected-items')
      return;

    const form = forms[+formIndex] as FormInstance<FormRulesInstance>;
    if (!form.isFieldsTouched())
      return;

    type FormData = IndexedCustomGroup & { rules: RuleGroup[]; };
    const values: FormData = form.getFieldsValue(true);

    const data: CreateCustomGroupDTO = {
      class: null,
      label: null,
      hw_type: null,
      subsystem: null,
      custom_group_folder_id: null,
      groups: null
    };

    Object.keys(data).forEach((key: string) => {
      data[key] = values[key];
    });

    const groupFolder = folders.find(mdn => String(mdn.group_id) == String(data.custom_group_folder_id));

    if (data.custom_group_folder_id === 'root' || groupFolder)
      data.custom_group_folder_id = null;
    if (groupFolder) {
      data.group_id = groupFolder.group_id;
    }

    if (data.class === ACROSS_VALUE.CLASS && data.hw_type === ACROSS_VALUE.CLASS && data.subsystem === ACROSS_VALUE.SUBSYSTEM || !isClassWithHwType(data.class) || !data.hw_type)
      data.hw_type = null;

    data.groups = values.rules.map(formatRuleDataForApi);

    // ? Might be better way to unTouche form after save -> save icon
    function unToucheForm() {
      const touched = form.getFieldsValue(true, ({ touched }) => touched);
      const unTouche: { touched: boolean, name: NamePath; }[] = [];

      function makePath(ref: unknown, path?: (string | number)[]) {
        if (!ref)
          return;

        if (Array.isArray(ref)) {
          ref.map((r: unknown, index) => {
            const nextPath: NamePath = [...path, index];
            unTouche.push({ name: nextPath, touched: false });
            makePath(r, nextPath);
          });

          return;
        }

        if (typeof ref === 'object') {
          Object.keys(ref).map(key => {
            const nextPath: NamePath = path ? [...path, key] : [key];
            unTouche.push({ name: nextPath, touched: false });
            makePath(ref[key], nextPath);
          });

          return;
        }
      }

      makePath(touched);
      form.setFields(unTouche);
    }

    if (values.custom_group_id) {
      putApi<BasicResponseDTO, CreateCustomGroupDTO>(`${API_URL.CUSTOM_GROUPS}/${values.custom_group_id}`, data).then(
        () => {
          Log.info(`Custom group ${values.label} updated.`);
          setCgs(prev => prev.map(c => c.custom_group_id !== values.custom_group_id ? c : { ...c, custom_group_folder_id: data.custom_group_folder_id, group_id: data.group_id }));
          unToucheForm();
          void GLOB.menuService.reloadCustomGroups();
        },
        errorResponse(`Failed to update custom group ${values.label}`)
      );

      return;
    }

    postApi<CustomGroupResponseDTO, CreateCustomGroupDTO>(API_URL.CUSTOM_GROUPS, data).then(
      ({ data: { data: cg } }) => {
        Log.info(`Custom group ${values.label} saved.`);
        setCgs(prev => prev.map(c => {
          if (c.index !== +formIndex)
            return c;

          return { ...cg, index: c.index, hw_type: acrossHwType(cg) };
        }));
        unToucheForm();
        void GLOB.menuService.reloadCustomGroups();
      },
      errorResponse(`Failed to save custom group ${values.label}`)
    );
  };

  const handleDelete = (cgId: IndexedCustomGroup & XmTableEntry, index: number) => () => {
    setActiveRows(prev => prev[0] === index.toString() ? [] : prev);

    if (cgId.custom_group_id) {
      setIsLoadingDelete(true);
      axios.delete(`${API_URL.CUSTOM_GROUP}/custom_groups/${cgId.custom_group_id}`).then(
        resolveDelete,
        (reason: AxiosError) => Log.error('Failed to delete custom group!', reason)
      ).finally(() => setIsLoadingDelete(false));

      function resolveDelete() {
        setCgs(prev => prev.filter(cg => cg.index !== index).map((cg, index) => ({ ...cg, index })));
        void GLOB.menuService.reloadCustomGroups();
      }

      return;
    }

    setCgs(prev => prev.filter(cg => cg.index !== index).map((cg, index) => ({ ...cg, index })));
  };

  function makeBaseColProps(dataIndex: string) {
    return {
      dataIndex,
      width: "14em",
      minWidth: "14em",
      className: 'xm-col',
      plainRender: true,
      sorter: (l: unknown, r: unknown) => (GLOB.naturalSort(l[dataIndex], r[dataIndex]))
    };
  }

  const columns: ColProps<IndexedCustomGroup & XmTableEntry>[] = [
    {
      key: 'expand',
      plainRender: true,
      width: EXPAND_COL_WIDTH,
      className: 'ant-table-row-expand-icon-cell',
      render: (_, record) => <ExpandIcon rowKey={`${record.index}`} />
    },
    {
      title: 'Name',
      filter: { field: ['label'] },
      ...makeBaseColProps('label'),
      width: "26em", // LabelInput min-width 310px
      minWidth: "26em",
      render: () => <LabelInput />
    },
    {
      title: 'Subsystem',
      ...makeBaseColProps('subsystem'),
      filters: cgs.map(cg => cg.subsystem).filter((ss, ind, arr) => ss && arr.indexOf(ss) === ind).map(ss => ({ text: subTypes[cls]?.find(subsys => subsys.subsystem === ss).label, value: ss })), // hotfix for subsystem alias label, no type
      onFilter: (value, record) => record.subsystem === value,
      render: () => <SubsystemSelect subsystems={subsystems} />
    },
    {
      title: 'Folder',
      dataIndex: "custom_group_folder_id",
      width: "14em",
      minWidth: "14em",
      className: 'xm-col',
      plainRender: true,
      render: () => <FolderSelect folders={folders} name='custom_group_folder_id' rules={[{ required: true }]} data-testid="cg-folder-select" />
    },
    {
      key: 'actions',
      plainRender: true,
      width: '6em',
      render: (_, record) => <ActionsBts onClick={handleDelete(record, record.index)} />
    }
  ];

  if (isClassWithHwType(cls)) {
    function getSubsPromis(hwType: string): PromiseSubs | undefined {
      if (subsPromises.current[hwType])
        return subsPromises.current[hwType];

      if (hwType === cls)
        return;

      subsPromises.current[hwType] = getSubsystems(hwType, subsPromises.current.controller.signal);
      return subsPromises.current[hwType];
    }

    // TODO: missing filter labels of LPAR subsystems
    columns.splice(columns.findIndex(col => col.dataIndex === 'subsystem'), 1,
      {
        title: 'Type',
        filters: cgs.map(cg => cg.hw_type).filter(Boolean).filter(GLOB.uniqueArrayFilter).map(ht => ({ text: hwTypes?.find(hw => hw.hw_type === ht)?.label || ht, value: ht })),
        onFilter: (value, record) => record.hw_type === value,
        ...makeBaseColProps('hw_type'),
        render: () => <HwTypeSelect hwTypes={hwTypes} cls={cls} />
      },
      {
        title: 'Subsystem',
        ...makeBaseColProps('subsystem'),
        filters: cgs.map(cg => cg.subsystem).filter((ss, ind, arr) => ss && arr.indexOf(ss) === ind).map(ss => ({ text: subsystems?.find(subsys => subsys.subsystem === ss)?.label || ss, value: ss })),
        onFilter: (value, record) => record.subsystem === value,
        render: () => <SubsystemLparSelect loadedSubsystems={lparSubsystems} getSubsPromis={getSubsPromis} classSubsystems={subsystems} />
      },
    );
  }

  const toggleRow = (rowKey: string) => setActiveRows(prev => prev.includes(rowKey) ? [] : [rowKey]);
  const expandRow = (rowKey: string) => setActiveRows(prev => prev.includes(rowKey) ? prev : [rowKey]);

  const handleAddDefinition = () => {
    setCgs(prev => ([
      {
        class: cls,
        label: undefined,
        hw_type: undefined,
        subsystem: undefined,
        groups: [
          {
            items: [],
            parents: undefined,
            regex: undefined,
          }
        ],
        index: prev.length
      },
      ...prev,
    ]));

    setActiveRows([`${cgs.length}`]);
  };

  const { readonly } = GLOB.userInfo;

  return (
    <div style={{ position: "relative", width: "min-content" }}>
      <Button style={{ display: 'block', marginBottom: '1em' }}
        title='Add custom group definition'
        disabled={readonly}
        onClick={handleAddDefinition}>
        Add Custom Group
      </Button>
      <CgItemsContext.Provider value={{ cgs }}>
        <CgExpandContext.Provider value={{ activeRows, toggleRow, expandRow, colSpan: columns.length }}>
          <Form.Provider onFormFinish={handleSaveCg}>
            <XmHelp href='https://xormon.com/custom_groups.php' style={{
              top: 9,
              right: 0,
              position: "absolute",
            }} />
            <tscope.XmTable
              loading={isLoadingDelete}
              className='xm-cg-table'
              columns={columns}
              renderProps={{ noTooltip: true }}
              dataSource={cgs}
              rowKey={(cg: IndexedCustomGroup) => `${cg.index}`}
              onRow={cg => ({ cg, "aria-disabled": true })}
              components={{
                body: {
                  wrapper: BodyWrapper
                }
              }}
              fillHeight
            />
          </Form.Provider>
        </CgExpandContext.Provider>
      </CgItemsContext.Provider>
    </div>
  );
}

// Virtualization, LAN from v2.4
const acrossHwType = (cg: CustomGroup) => !cg.hw_type && cg.class === ClassKey.VIRTUALIZATION ? ClassKey.VIRTUALIZATION : cg.hw_type;

const getSubsystems = (hwType: string, signal: AbortSignal) => axios.get<SubsystemsResponseDTO>(`${API_URL.ARCHITECTURE}/hw_types/${hwType}/subsystems?type=custom_group&active=true&skip_acl=true`, { signal });

const ExpandedRowRender = ({ cls }: { cls: string; }) => {
  // xmRule resets form data on change
  'use no memo';
  const form = Form.useFormInstance<FormCg>();
  Form.useWatch('hw_type', form);
  Form.useWatch('subsystem', form);

  return <FormSelect cls={cls} hw_type={form.getFieldValue('hw_type')} subsystem={form.getFieldValue('subsystem')} mountPoint={['rules']} />;
};


function ExpandIcon({ rowKey }: { rowKey: string; }) {
  const { activeRows, toggleRow } = useContext(CgExpandContext);
  const expanded = activeRows.includes(rowKey);

  return <button
    type='button'
    className={`ant-table-row-expand-icon ant-table-row-expand-icon-${expanded ? 'expanded' : 'collapsed'}`}
    aria-label={expanded ? 'Collapse row' : 'Expand row'}
    aria-expanded={expanded}
    onClick={() => toggleRow(rowKey)}
  />;
}

function ExpandedRowSlot({ rowKey, cls }: { rowKey: string; cls: string; }) {
  const { activeRows, colSpan } = useContext(CgExpandContext);
  const isOpen = activeRows.includes(rowKey);
  // like antd: keep an expanded row mounted once opened
  const [wasOpened, setWasOpened] = useState(isOpen);
  if (isOpen && !wasOpened)
    setWasOpened(true);

  if (!isOpen && !wasOpened)
    return null;

  return (
    <tr className='ant-table-expanded-row ant-table-expanded-row-level-1' style={isOpen ? undefined : { display: 'none' }}>
      <td className='ant-table-cell' colSpan={colSpan}>
        <ExpandedRowRender cls={cls} />
      </td>
    </tr>
  );
}

type Children = ReactElement<BodyRowProps<IndexedCustomGroup>> & Attributes;
function BodyWrapper(props: PropsWithChildren) {
  const result = { ...props };
  if (props.children && Array.isArray(props.children) && props.children.length > 1 && Array.isArray(props.children[1])) {
    result.children = [...props.children];
    result.children[1] = (props.children[1] as Children[]).map(c => {
      const { record } = c.props;

      return (
        <FormRow key={`${c.key}-${record.custom_group_id}`} formData={record}>
          {c}
          <ExpandedRowSlot rowKey={`${record.index}`} cls={record.class} />
        </FormRow>
      );
    });
  }

  return <tbody {...result} />;
}

function FormRow({ children, formData: { index, ...formData } }: PropsWithChildren<{ formData: IndexedCustomGroup; }>) {
  const [form] = Form.useForm<CustomGroup>();
  const { expandRow } = useContext(CgExpandContext);
  const [isFormTouched, setIsFormTouched] = useState(form.isFieldsTouched());
  usePrompt({ message: 'You have unsaved Custom group!' }, isFormTouched);
  const handleValuesChange = (changedValues: Partial<CustomGroup>) => {
    setIsFormTouched(true);

    if ('hw_type' in changedValues || 'subsystem' in changedValues)
      expandRow(`${index}`);
  };

  if (!form.isFieldsTouched() && isFormTouched)
    setIsFormTouched(false);

  return (
    <Form
      form={form}
      name={index.toString()}
      onValuesChange={handleValuesChange}
      component={false}
      initialValues={{
        ...formData,
        rules: formData.groups.map(groups2Rules),
        custom_group_folder_id: formData.custom_group_id && !formData.custom_group_folder_id ? formData.group_id ?? 'root' : formData.custom_group_folder_id
      }}
    >
      {children}
    </Form>
  );
}

const errorResponse = (msg: string) => (reason: AxiosError<BasicResponseDTO>) => {
  if (reason.response.status === 422) {
    Log.error(reason.response.data.error, reason);
    return;
  }

  Log.error(msg, reason);
};

export default CustomGroups;