import { ClassKey } from '@const/class.constants';
import { ClassesResponseDTO, HwTypesResponseDTO, IHwTypeBase, Subsystem, SubsystemsResponseDTO } from '@dto/architecture.dto';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { CreateCustomGroupDTO, CustomGroup, CustomGroupFolderTree, CustomGroupFoldersResponseDTO, CustomGroupResponseDTO, CustomGroupsResponseDTO, GroupCustomGroupFoldersTreeDTO } from '@dto/customGroup.dto';
import { BodyRowProps } from '@rc-component/table/es/Body/BodyRow';
import { Button, Form, FormInstance, TabPaneProps } from 'antd';
import { FormProviderProps } from 'antd/es/form/context';
import { NamePath } from 'antd/es/form/interface';
import axios, { AxiosError, AxiosResponse } from 'axios';
import { Attributes, PropsWithChildren, ReactElement, createContext, useContext, useEffect, useRef, useState } from 'react';
import { GridScope } from 'src/component/grid/Grid';
import { ColProps, IGridEntry } from "src/component/grid/gridTypes";
import { XmHelp } from 'src/component/help/XmHelp';
import { formatRuleDataForApi } from 'src/component/selectItems/XmRule';
import FormSelect, { FormRulesInstance, RuleGroup } from 'src/component/selectItems/XmRuleList';
import { XmSpinner } from 'src/component/spinner/XmSpinner';
import XmTabsSticky from 'src/component/stickyTab/XmTabsSticky';
import { CLASS_ORDER, FoldersContext, FormCg, IndexedCustomGroup, groups2Rules } from "src/content/configuration/cg/cgTypes";
import { subTypes } from 'src/content/configuration/dashboard/graphBuilder/graphBuilderTypes';
import { API_URL } from 'src/data/Api';
import { isClassLPAR } from 'src/data/Class';
import { usePrompt } from 'src/hook/usePrompt';
import { MenuNode } from 'src/model/MenuNode';
import { Log } from 'src/service/log.service';
import { GLOB } from 'src/util/Glob';
import { postApi, putApi } from 'src/util/apiCalls';
import { ACROSS_VALUE, ActionsBts, FolderSelect, HwTypeSelect, LabelInput, PromiseSubs, SubsystemLparSelect, SubsystemSelect } from './Columns';
import { ContextState, CustomFolderContextMenu, MenuDataNode } from './CustomFolderContextMenu';
import './CustomGroups.less';


interface Tab extends Omit<TabPaneProps, 'tab'> {
  key: string;
  label: React.ReactNode;
}

type ApiData = [
  AxiosResponse<CustomGroupsResponseDTO>,
  AxiosResponse<CustomGroupFoldersResponseDTO>,
  AxiosResponse<GroupCustomGroupFoldersTreeDTO>,
  AxiosResponse<ClassesResponseDTO>,
];

const CgItemsContext = createContext<{ cgs: IndexedCustomGroup[]; }>(undefined);

function CustomGroups() {
  const [tabs, setTabs] = useState<Tab[]>();
  const [isLoading, setIsLoading] = useState(true);
  const [folders, setFolders] = useState<MenuDataNode[]>();
  const contextMenu = useRef<CustomFolderContextMenu>(
    new CustomFolderContextMenu(() => ({ folders }), ({ folders }: ContextState) => setFolders(folders))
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
      const initTabs: Tab[] = [];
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
    <FoldersContext.Provider value={{ folders }}>
      <XmTabsSticky
        className='xm-cg xm-form-no-message'
        style={{ overflow: 'visible' }}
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
  const { folders } = useContext(FoldersContext);
  const [hwTypes, setHwTypes] = useState<IHwTypeBase[]>();
  const [isLoading, setIsLoading] = useState(() => isClassLPAR(cls));
  const [cgs, setCgs] = useState<IndexedCustomGroup[]>(items.map((cg, index) => ({ ...cg, index, hw_type: !cg.hw_type && cg.class === ClassKey.VIRTUALIZATION ? ClassKey.VIRTUALIZATION : cg.hw_type })).sort((a, b) => GLOB.naturalSort(a.label, b.label)));
  const [gs] = useState(() => new GridScope<IndexedCustomGroup>());
  const [activeRows, setActiveRows] = useState<string[]>([]);
  const [isLoadingDelete, setIsLoadingDelete] = useState(false);

  const subsPromises = useRef<PromisesSubs>({
    promises: {},
    controller: new AbortController()
  });

  useEffect(() => {
    if (!isClassLPAR(cls))
      return;

    const controller = new AbortController();
    axios.get<HwTypesResponseDTO>('/api/architecture/v1/hw_types?type=customGroup&active=true', { signal: controller.signal, params: { class: cls } }).then(
      hwTypes => setHwTypes(hwTypes.data.data),
      (reason: AxiosError) => Log.error(`Failed to get hw_types for class ${cls}`, reason)
    ).finally(() => setIsLoading(false));

    return () => {
      controller.abort();
      subsPromises.current.controller.abort();
    };
  }, []);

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

    if (data.class === ACROSS_VALUE.CLASS && data.hw_type === ACROSS_VALUE.CLASS && data.subsystem === ACROSS_VALUE.SUBSYSTEM || !isClassLPAR(data.class))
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
          setCgs(prev => ([...prev]));
          unToucheForm();
          GLOB.menuService.reloadCustomGroups();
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

          return { ...cg, index: c.index, hw_type: cg.hw_type ? cg.hw_type : ClassKey.VIRTUALIZATION }; // Cros-platform, only Virtualization
        }));
        unToucheForm();
        GLOB.menuService.reloadCustomGroups();
      },
      errorResponse(`Failed to save custom group ${values.label}`)
    );
  };

  const handleDelete = (cgId: IndexedCustomGroup & IGridEntry, index: number) => () => {
    if (index.toString() == activeRows[0])
      setActiveRows([]);

    if (cgId.custom_group_id) {
      setIsLoadingDelete(true);
      axios.delete(`${API_URL.CUSTOM_GROUP}/custom_groups/${cgId.custom_group_id}`).then(
        resolveDelete,
        (reason: AxiosError) => Log.error('Failed to delete custom group!', reason)
      ).finally(() => setIsLoadingDelete(false));

      function resolveDelete() {
        setCgs(prev => prev.filter(cg => cg.index !== index).map((cg, index) => ({ ...cg, index })));
        GLOB.menuService.reloadCustomGroups();
      }

      return;
    }

    setCgs(prev => prev.filter(cg => cg.index !== index).map((cg, index) => ({ ...cg, index })));
  };

  function makeBaseColProps(dataIndex: string) {
    return {
      dataIndex,
      minWidth: "14em",
      className: 'xm-col',
      plainRender: true,
      sorter: (l: unknown, r: unknown) => (GLOB.naturalSort(l[dataIndex], r[dataIndex]))
    };
  }

  const columns: ColProps<IndexedCustomGroup & IGridEntry>[] = [
    {
      title: 'Name',
      filter: { field: ['label'] },
      ...makeBaseColProps('label'),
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

  if (isClassLPAR(cls)) {
    function getSubsPromis(hwType: string): PromiseSubs | undefined {
      if (subsPromises.current[hwType])
        return subsPromises.current[hwType];

      if (hwType === cls)
        return;

      subsPromises.current[hwType] = axios.get<SubsystemsResponseDTO>(`${API_URL.ARCHITECTURE}/hw_types/${hwType}/subsystems?type=custom_group&active=true&skip_acl=true`, { signal: subsPromises.current.controller.signal });
      return subsPromises.current[hwType];
    }

    // TODO: missing filter labels of LPAR subsystems
    columns.splice(1, 1,
      {
        title: 'Type',
        filters: cgs.map(cg => cg.hw_type).filter(GLOB.uniqueArrayFilter).map(ht => ({ text: hwTypes?.find(hw => hw.hw_type === ht)?.label || ht, value: ht })),
        onFilter: (value, record) => record.hw_type === value,
        ...makeBaseColProps('hw_type'),
        render: () => <HwTypeSelect hwTypes={hwTypes} cls={cls} loading={isLoading} />
      },
      {
        title: 'Subsystem',
        ...makeBaseColProps('subsystem'),
        filters: cgs.map(cg => cg.subsystem).filter((ss, ind, arr) => ss && arr.indexOf(ss) === ind).map(ss => ({ text: ss, value: ss })),
        onFilter: (value, record) => record.subsystem === value,
        render: () => <SubsystemLparSelect getSubsPromis={getSubsPromis} />
      },
    );
  }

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
        <Form.Provider onFormFinish={handleSaveCg}>
          <XmHelp href='https://xormon.com/custom_groups.php' style={{
            top: 9,
            right: 0,
            position: "absolute",
          }} />
          <gs.Grid
            loading={isLoadingDelete}
            className='xm-cg-table'
            columns={columns}
            dataSource={cgs}
            rowKey={(cg: IndexedCustomGroup) => `${cg.index}`}
            onRow={cg => ({ cg, "aria-disabled": true })}
            expandable={{
              expandedRowRender: cg => <ExpandedRowRender cls={cg.class} />,
              expandedRowKeys: activeRows,
              onExpand: (isOpen, cg) => { setActiveRows(isOpen ? [`${cg.index}`] : []); },
            }}
            components={{
              body: {
                wrapper: BodyWrapper
              }
            }}
            topOffset={150}
          />
        </Form.Provider>
      </CgItemsContext.Provider>
    </div>
  );
}

const ExpandedRowRender = ({ cls }: { cls: string; }) => {
  const form = Form.useFormInstance<FormCg>();
  Form.useWatch<string>('hw_type', form);
  Form.useWatch<string>('subsystem', form);

  return <FormSelect cls={cls} hw_type={form.getFieldValue('hw_type')} subsystem={form.getFieldValue('subsystem')} mountPoint={['rules']} />;
};


type Children = ReactElement<BodyRowProps<IndexedCustomGroup>> & Attributes;
function BodyWrapper(props: PropsWithChildren) {
  const result = { ...props };
  if (props.children && Array.isArray(props.children) && props.children.length > 1 && Array.isArray(props.children[1])) {
    result.children = [...props.children];
    result.children[1] = (props.children[1] as Children[]).map(c => {
      return (
        <FormRow key={`${c.key}-${c.props.record.custom_group_id}`} formData={c.props.record}>
          {c}
        </FormRow>
      );
    });
  }

  return <tbody {...result} />;
}

function FormRow({ children, formData: { index, ...formData } }: PropsWithChildren<{ formData: IndexedCustomGroup; }>) {
  const [form] = Form.useForm<CustomGroup>();
  const [isFormTouched, setIsFormTouched] = useState(form.isFieldsTouched());
  usePrompt({ message: 'You have unsaved Custom group!' }, isFormTouched);
  const handlePageLeave = () => {
    setIsFormTouched(true);
  };

  if (!form.isFieldsTouched() && isFormTouched)
    setIsFormTouched(false);

  return (
    <Form
      form={form}
      name={index.toString()}
      onValuesChange={handlePageLeave}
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