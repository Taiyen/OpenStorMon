import {
  CopyOutlined,
  DeleteOutlined,
  EditOutlined,
  ExportOutlined,
  PlayCircleOutlined,
  SettingOutlined,
  WarningOutlined
} from '@ant-design/icons';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { IHwTypeBase } from '@dto/architecture.dto';
import { ArrayResponseDTO } from '@dto/basicResponse.dto';
import { ItemCustomLink } from "@dto/customLinks.dto";
import { hasSoftLimitOnly, isOverLimit } from "@dto/util/LicenseUtil";
import { Export } from '@dto/pageResponse.dto';
import { BaseDeviceProps } from '@hostcfgs/deviceProps';
import { ValidateErrorEntity } from '@rc-component/form/es/interface';
import { Button, Card, Checkbox, Form, FormInstance, Input, Popconfirm } from 'antd';
import { FormItemProps, Rule, RuleObject } from 'antd/es/form';
import { NamePath, StoreValue } from 'antd/es/form/interface';
import { debounce } from 'lodash-es';
import { Component, ReactNode, createRef } from 'react';
import { useAppGlobStore } from 'src/appGlobalStore';
import { XmHelp } from 'src/component/help/XmHelp';
import { XmModal } from "src/component/modal/XmModal";
import { TableTooltip } from 'src/component/table/XmTable';
import { ColProps, XmTableProps } from "src/component/table/tableTypes";
import XmTableUtil from 'src/component/tableUtil/XmTableUtil';
import { API_URL } from 'src/data/Api';
import { Const } from 'src/data/Const';
import { Label } from 'src/data/Label';
import { BasicFormProps, FormValidateMessages, HostCfgCardProps } from 'src/data/props';
import { DataService } from 'src/service/data.service';
import { Log } from 'src/service/log.service';
import { postApi } from 'src/util/apiCalls';
import { Deferred } from 'src/util/Deferred';
import { GLOB } from 'src/util/Glob';
import { TextUtil } from 'src/util/TextUtil';
import { nameof } from 'ts-simple-nameof';
import { ImportConnectionTest } from '../../../configuration/exportImport/importRRD/components/importConnectionTest';
import CustomLink from "../../../tools/cmdb/customLinks/CustomLink";
import { sortCustomLinks } from "../../../tools/cmdb/customLinks/sortCustomLinks";
import CustomLinksFormList from "../../../tools/cmdb/customLinks/CustomLinksFormList";
import AdvancedSettingsCFG from '../AdvancedSettingsCFG';
import {
  createHostCfg,
  deleteHostCfg,
  fetchData,
  getHostCfgList,
  getVendors,
  updateHostCfg
} from '../ConfigurationService';
import { HostCfgItem } from '../ConfigurationTypes';
import { ConnectionTestModal } from '../ConnectionTest';
import '../HostCfg.less';
import TableConfiguration from '../TableConfiguration';
import { AbstractDevice } from '../stor/AbstractDevice';

export interface PlatformState<P extends BaseDeviceProps, S> {
  data: HostCfgItem<P>[];
  dialog: Partial<S>;
  cfgInEdit: HostCfgItem<P>;
  modalVisible: boolean;
  actionName: string;
  timestamp: number;
  saving: boolean;
  canAddDevice: boolean;
  key?: string;
  useReset?: boolean;
  export?: Export;
  proxyColumn: boolean;
  isModalOpen?: boolean;
  record?: HostCfgItem<P>;
  isConnTestOpen?: boolean;
}

export abstract class AbstractPlatform<P extends BaseDeviceProps, S = Record<string, unknown>, T extends PlatformState<P, S> = PlatformState<P, S>>
  extends Component<unknown, T> {

  private readonly columns: ColProps<HostCfgItem<P>>[] = ([
    {
      title: 'Name',
      key: 'hostalias',
      filter: { field: ['label'] },
      sorter: (a, b) => GLOB.naturalSort(a.label, b.label),
      render: (value, record) => ((!record.target)
        ? <a
          className='d-flex hover-info'
          title={record.data.description}
          onClick={() => this.showModalForm(record, 'Edit')}
        >
          {record.label}
        </a>
        : <span className='d-flex' title={record.data.description}>{record.label}</span>
      ),
    },
    {
      title: 'Hostname',
      key: 'host',
      render: (value, record) => {
        const hosts = this.parseHosts(record.data);
        return hosts.join(', ');
      },
    },
    {
      title: 'Proxy',
      key: 'proxy',
      render: (value, record) =>
        (record.target === true ? record.data.sourceAddress : "")
    },
    {
      title: 'Test',
      key: 'test',
      render: (value, record) => (
        <Button
          type='text'
          className='hover-info text-center w-100'
          icon={<PlayCircleOutlined />}
          title='Test connection'
          onClick={() => this.testCon(record)}
          disabled={record.target || useAppGlobStore.getState().info?.backend?.demo}
        />
      ),
    },
    !GLOB.isProdEnv() && {
      title: 'Fetch',
      key: 'fetch',
      render: (value, record) => (
        <Button
          type='text'
          className='hover-info text-center w-100'
          icon={<PlayCircleOutlined />}
          title="Fetch data"
          onClick={() => fetchData(record)}
          disabled={record.target}
        />
      )
    },
    {
      title: 'Mgmt',
      key: 'management',
      render: (value, record) =>
        record.data.managementUrl && GLOB.isSafeUrl(record.data.managementUrl) ? (
          <Button
            type='text'
            className='hover-info text-center w-100'
            icon={<ExportOutlined />}
            title='Management'
            onClick={() => window.open(record.data.managementUrl, '_blank', 'noopener,noreferrer')}
          />
        ) : null,
    },
    {
      title: 'Edit',
      key: 'edit',
      render: (value, record) => (
        <Button
          type='text'
          className='hover-info text-center w-100'
          icon={<EditOutlined />}
          title='Edit configuration'
          onClick={() => this.showModalForm(record, 'Edit')}
          disabled={record.target}
        />
      ),
    },
    {
      title: 'Clone',
      key: 'clone',
      render: (value, record) => {
        const limited = this.isLicenseLimitReached(record.data.licType, true);
        return <Button
          type='text'
          className='hover-info text-center w-100'
          icon={<CopyOutlined />}
          title={limited ? Label.LICENSE_LIMIT : 'Clone configuration'}
          onClick={() =>
            this.showModalForm({ ...record, hostcfg_id: null, source: record.hostcfg_id }, 'Clone')
          }
          disabled={record.target || limited}
        />;
      },
    },
    {
      title: 'Delete',
      key: 'delete',
      render: (value, record) =>
        <Popconfirm
          okText='Delete'
          title={
            <span style={{ marginLeft: '0.5em' }}>
              Delete <strong>{record.label}</strong> configuration? <br />
              {record.target && <span style={{ color: 'red' }}>This configuration is from target proxy! Device should be deleted on target!</span>}
            </span>
          }
          onConfirm={() => this.deleteCfg(record)}
          icon={<WarningOutlined style={{ fontSize: '1.5em', top: '0.25em' }} />}
        >
          <Button
            type='text'
            className='hover-danger text-center w-100'
            icon={<DeleteOutlined />}
            title='Delete configuration'
          />
        </Popconfirm>
      ,
    },
    {
      key: 'advanced',
      title: 'Advanced',
      render: (_, record) => (
        <Button
          type='text'
          className='hover-info w-100'
          icon={<SettingOutlined />}
          title='Advanced settings'
          onClick={() => {
            this.setIsModalOpen(true);
            this.setRecord(record);
          }}
          disabled={record.target}
        />
      )
    },
    {
      key: 'links',
      title: 'Links',
      render: (_, record) => (
        <span className='xm-custom-links-cell'>
          {(record.custom_links as Omit<ItemCustomLink, 'item'>[] | undefined)?.map(link => <CustomLink key={link.id} {...link} />)}
        </span>
      ),
    },
    {
      key: 'description',
      title: 'Description',
      render: (value, record) => {
        return <TableTooltip title={record.data.description}>{TextUtil.trimEnd(record.data.description, 64)}</TableTooltip>;
      }
    },
  ] as ColProps<HostCfgItem<P>>[]).filter(Boolean);

  protected readonly abortCtrl = new AbortController();
  private readonly deferredSave = new Deferred();
  private readonly deferredMounted = new Deferred();
  private readonly cls: new () => P;
  private readonly debouncedChangeState = debounce((changedValues: Partial<HostCfgItem>, _values) => {
    this.setState({ cfgInEdit: this.formRef.current.getFieldsValue(true) });
    const host = AbstractDevice.findKey(changedValues, 'host', []);
    if (host) {
      AbstractDevice.removeWhitespace(host.value, host.name, this.formRef.current);
    }
  }, Const.TIMEOUT_DEBOUNCE_SHORT);
  private vendorKey: string;
  private modelKey: string;

  protected abstract installUrl: string;
  protected readonly hwType: HwTypeKey;
  protected hwTypeFull: IHwTypeBase;
  protected readonly formRef = createRef<FormInstance<HostCfgItem<P>>>();
  protected readonly uniqueNameRule: Rule = {
    validateTrigger: ['onChange'],
    validator: GLOB.debounceAsync(
      (
        _rule: RuleObject,
        value: StoreValue,
        _callback: (error?: string) => void
      ): Promise<void | string> => {
        if (this.isEdit() && this.state.cfgInEdit.label === value) return Promise.resolve();
        if (this.getFilteredData().some((cfg) => cfg.label === value)) {
          const msg = `Name ${value} already used!`;
          Log.warn(msg);
          return Promise.reject(new Error(msg));
        }
        return Promise.resolve();
      },
      Const.TIMEOUT_DEBOUNCE_LONG
    ),
  };

  protected cannotAddReason: string = Label.LICENSE_LIMIT;
  readonly state: T;

  constructor(props, hwType: HwTypeKey, cls: new () => P) {
    super(props);
    this.saveCfg = this.saveCfg.bind(this);
    this.onFormFinishFailed = this.onFormFinishFailed.bind(this);
    this.state = {
      data: [],
      dialog: {},
      cfgInEdit: null,
      modalVisible: false,
      actionName: '',
      timestamp: null,
      saving: false,
      canAddDevice: false,
      proxyColumn: false,
      key: "xmHostCfgModal",
      useReset: false,
      export: {
        fileName: "devices_export",
        method: "POST",
        url: "/api/exporter/v1/values",
        body: {
          headers: ["Device", "Hostname", "Description"],
          values: this.mapValues([])
        }
      }

    } as T;
    this.hwType = hwType;
    this.cls = cls;
    this.init();
  }

  protected getFilteredData() {
    return this.state.data;
  }

  protected resetFilters(key: string) {
    this.setState(prev => ({
      ...prev,
      key: Math.random().toString(),
      useReset: false,
      export: { ...this.state.export, body: { ...this.state.export.body, values: this.mapValues(this.state.data) } }
    }));
    console.log(this.mapValues(this.state.data));
  }

  componentWillUnmount(): void {
    this.debouncedChangeState.cancel();
    this.deferredMounted.reject();
    this.abortCtrl.abort();
  }

  componentDidMount(): void {
    void GLOB.menuService.hwTypesLoaded.promise.then((types) => {
      this.hwTypeFull = types.find((ht) => ht.hw_type == this.hwType);
      void getVendors(this.hwTypeFull.class, this.abortCtrl.signal).then(response => {
        const vendors = response.data.data;
        for (const vendor of vendors) {
          const model = vendor.models?.find(m => m.hw_type === this.hwType);
          if (model) {
            this.vendorKey = vendor.vendor_key;
            this.modelKey = model.model_key;
            break;
          }
        }
      });
      return types;
    });
    this.deferredMounted.resolve();
  }

  componentDidUpdate(_prevProps: Readonly<unknown>, prevState: Readonly<PlatformState<P, S>>): void {
    if (prevState.data.length !== this.state.data.length) {
      this.setState(prev => ({ ...prev, proxyColumn: this.hasProxyColumn() }));
    }
  }

  private init() {
    void getHostCfgList(null, this.hwType).then((response) => {
      void this.deferredMounted.promise.then(() => {
        const data = response.data.data.map((cfg) => ({
          ...cfg,
          key: cfg.hostcfg_id,
          custom_links: sortCustomLinks(cfg.custom_links ?? []),
        })) as HostCfgItem<P>[];
        this.setState({ data }, () => this.setState({ canAddDevice: this.canAddDevice(), proxyColumn: this.hasProxyColumn(), export: { ...this.state.export, body: { ...this.state.export.body, values: this.mapValues(data) } } }));
      });
    });
    void DataService.checkVersionReload();
  }

  private parseHosts(hostProperty): string[] {
    if (typeof hostProperty === 'string') return [hostProperty];
    else if (Array.isArray(hostProperty)) {
      return hostProperty.flatMap((child) => this.parseHosts(child));
    } else if (typeof hostProperty === 'object') {
      const hosts: string[] = [];
      for (const key in hostProperty) {
        if (
          Object.hasOwn(hostProperty, key) &&
          key.toLowerCase().includes('host')
        ) {
          const element = hostProperty[key];
          hosts.push(...this.parseHosts(element));
        }
      }
      return hosts;
    }
    return [];
  }

  /**
   * True when the licence has no room for one more device of this hw type and licence sub-type.
   * @param includeSoft also count an exceeded soft limit; the add button reports it by a dialog instead
   */
  protected isLicenseLimitReached(subType?: string, includeSoft = false) {
    const hwType = GLOB.menuService.hwTypes.find(ht => ht.hw_type === this.hwType);
    const limits = useAppGlobStore.getState().info.backend.limits;
    if (!includeSoft && hasSoftLimitOnly(limits, hwType.class, hwType.hw_type)) return false;
    return isOverLimit(limits, this.state.data, hwType.class, hwType.hw_type, subType);
  }

  protected canAddDevice() {
    return !this.isLicenseLimitReached();
  }

  protected getSubTypeLimit(type?: string) {
    const hwType = GLOB.menuService.hwTypes.find(ht => ht.hw_type === this.hwType);
    const clsLimit = useAppGlobStore.getState().info.backend.limits[hwType.class];
    if (!clsLimit) return;
    const typeLimits = clsLimit.hwTypes[hwType.hw_type]?.types;
    if (!typeLimits) return;
    for (const key in typeLimits) {
      if (Object.hasOwn(typeLimits, key)) {
        const limit = typeLimits[key];
        if ((!type || type === key) && limit >= 0 && this.state.data.filter(cfg => cfg.data.licType === key).length >= limit)
          return { limit, hwType, key };
      }
    }
  }

  private hasProxyColumn() {
    return this.getFilteredData().filter(item => item.target).length > 0;
  }

  protected abstract getFormItems(cfg: HostCfgItem<P>): ReactNode;

  protected testCon(cfg: HostCfgItem<P>) {
    this.setState({ cfgInEdit: cfg, timestamp: Date.now() });
  }

  protected async deleteCfg(cfg: HostCfgItem<P>) {
    const promise = deleteHostCfg(cfg);
    void promise.then((_) => {
      this.setState(prev => ({ data: prev.data.filter((hci) => hci.hostcfg_id !== cfg.hostcfg_id) }));
      this.init();
      Log.info('Successfully deleted configuration ' + cfg.label);
    });
    return promise;
  }

  protected setIsModalOpen = (value: boolean) => {
    this.setState({ isModalOpen: value });
  };

  protected setRecord(cfg: HostCfgItem<P>) {
    this.setState({ record: cfg });
  }

  protected getCfgToSave() {
    return this.formRef.current.getFieldsValue(true) as HostCfgItem<P>;
  }

  protected saveCfg(_: HostCfgItem) {
    const cfg = this.getCfgToSave();
    cfg.custom_links = (cfg.custom_links ?? []).filter(link => link.label && link.url);
    if (cfg.hostcfg_id) {
      cfg.data.updated = Date.now();
      delete cfg.key;
      updateHostCfg(cfg).then(
        (_) => {
          //this.init()
          this.deferredSave.resolve();
          Log.info(`Configuration ${cfg.label} updated.`);
        },
        (_) => this.deferredSave.reject()
      );
    } else {
      cfg.hw_type = this.hwType;
      cfg.data.created = Date.now();
      cfg.data.updated = null;
      cfg.vendor_key = this.vendorKey;
      cfg.model_key = this.modelKey;
      createHostCfg(cfg).then(
        (response) => {
          //this.init()
          const created = response.data.data;
          this.deferredSave.resolve();
          Log.info(`Configuration ${created.label} created.`);
          AbstractDevice.newDataDialog();
        },
        (_) => this.deferredSave.reject()
      );
    }
  }

  protected onFormFinishFailed(error: ValidateErrorEntity) {
    Log.error('Form contains error!', error);
    this.deferredSave.reject();
  }

  protected prepareCfgForModal(cfg: HostCfgItem<P>) {
    return cfg;
  }

  protected showModalForm(cfg: HostCfgItem<P>, actionName: string) {
    const prepared = this.prepareCfgForModal(cfg);
    const cfgInEdit = prepared.custom_links?.length ? prepared : { ...prepared, custom_links: [] };

    this.setState({
      cfgInEdit,
      modalVisible: true,
      actionName,
    });
  }

  protected path(selector: (props: HostCfgItem<P>) => unknown) {
    return nameof<HostCfgItem<P>>(selector).split('.') as NamePath<HostCfgItem<P>>;
  }

  protected isEdit() {
    return !!this.state.cfgInEdit?.hostcfg_id;
  }

  /**
   * Validates the form without the given fields, e.g. a required selection
   * that can only be filled after loading options from the device.
   * @param skip fields left out of the validation
   */
  private validateFieldsExcept(...skip: NamePath[]) {
    const skipped = skip.map(name => [name].flat().join('.'));
    const names = this.formRef.current.getFieldsError().map(field => field.name)
      .filter(name => !skipped.includes(name.join('.')));
    return this.formRef.current.validateFields(names);
  }

  /**
   * Validates the connection fields and asks the device for a list to pick from (regions, projects, …).
   * @param task microservice task that returns the list
   * @param selection the selection field, left out of the validation because it's filled from the result
   * @returns the list, or undefined when the form is invalid or the request failed (both already logged)
   */
  protected async loadOptions(task: string, selection: NamePath): Promise<string[] | undefined> {
    try {
      await this.validateFieldsExcept(selection);
    } catch (error) {
      Log.error('Form invalid', error);
      return;
    }
    const cfg = this.formRef.current.getFieldsValue(true) as HostCfgItem<P>;
    const query = cfg.hostcfg_id ? `?hostcfg_id=${cfg.hostcfg_id}` : '';
    try {
      const options = (await postApi<ArrayResponseDTO, P>(`${API_URL.MICROSERVICES}/${this.hwType}/${task}${query}`, cfg.data)).data.data;
      if (!options?.length) Log.warn(`No ${task} returned, please check your configuration!`);
      return options;
    } catch (error) {
      Log.error(`Failed to get ${task}!`, error);
    }
  }

  protected getPort(label: string, name: NamePath, props?: FormItemProps) {
    return AbstractDevice.getPort(label, name, props);
  }

  protected protoSelect() {
    return AbstractDevice.protoSelect();
  }

  protected commonCard(aliasLabel = 'Host alias') {
    return (
      <Card
        {...HostCfgCardProps}
        title='Common options'
        extra={
          <Form.Item
            labelCol={{ span: 19 }}
            wrapperCol={{ span: 5 }}
            label='Disabled'
            name={this.path((t) => t.disabled)}
            valuePropName='checked'
            style={{ marginLeft: '1em', marginBottom: 0 }}
          >
            <Checkbox />
          </Form.Item>
        }
      >
        <Form.Item
          label={aliasLabel}
          name={this.path((t) => t.label)}
          rules={[{ required: true, message: 'Please input host alias!' }, this.uniqueNameRule, GLOB.TitleCharactersValidatorRule]}
        >
          <Input />
        </Form.Item>

        <Form.Item label='Description' name={this.path((t) => t.data.description)}>
          <Input />
        </Form.Item>

        <Form.Item label='Management URL' name={this.path((t) => t.data.managementUrl)} rules={[{ pattern: GLOB.URL_PATTERN, message: "Management URL is not valid" }]}>
          <Input type='url' />
        </Form.Item>
      </Card>
    );
  }

  protected getNewDialogState(): S {
    return {} as S;
  }

  protected getNewData() {
    return new this.cls();
  }

  protected setUseReset = (value: boolean) => {
    this.setState({ useReset: value });
  };

  protected mapValues = (values: HostCfgItem[]) => {
    return values.map((cfg) => {
      const hosts = this.parseHosts(cfg.data);
      return [
        cfg.label,
        hosts.join(', '),
        cfg.data.description ? cfg.data.description : "",
      ];
    });
  };

  protected onChange: XmTableProps<HostCfgItem<P>>['onChange'] = (_p, filters, _s, extra) => {
    if (filters) {
      for (const key in filters) {
        if (filters[key]?.length !== null) {
          this.setUseReset(true);
          break;
        }
      }
    }
    this.setState({ export: { ...this.state.export, body: { ...this.state.export.body, values: this.mapValues(extra.currentDataSource) } } });
  };

  render(): ReactNode {
    return (
      <div className='xm-host-cfg xm-host-cfg-lpar'>
        <div className='xm-table-with-toolbar'>
          <div className='xm-host-cfg-buttons'>
            <Button
              disabled={!GLOB.isFreeOrExpiredTrial() && !this.state.canAddDevice}
              title={this.state.canAddDevice ? null : this.cannotAddReason}
              onClick={(_) => {
                if (GLOB.isFreeOrExpiredTrial() && !this.state.canAddDevice) {
                  AbstractDevice.freeLicenseLimitDialog();
                  return;
                }

                const hwType = GLOB.menuService.hwTypes.find(ht => ht.hw_type === this.hwType);
                const clsLimit = useAppGlobStore.getState().info.backend.limits[hwType.class];
                if (clsLimit) {
                  let softLimit = clsLimit.softLimit;
                  if (!softLimit?.exceeded) {
                    softLimit = clsLimit.hwTypes[hwType.hw_type]?.softLimit;
                  }
                  if (softLimit?.exceeded) {
                    AbstractDevice.softLimitDialog(softLimit);
                    return;
                  }
                }

                this.setState({ dialog: this.getNewDialogState() });
                const cfg = new HostCfgItem<P>();
                cfg.data = this.getNewData();
                this.showModalForm(cfg, 'New');
              }}
            >
              Add new device
            </Button>
            <Button
              style={{ marginLeft: '0.5em' }}
              disabled={this.state.data.length === 0}
              onClick={() => this.setState({ isConnTestOpen: true })}
            >
              Connection test all
            </Button>
            <XmTableUtil
              useReset={true}
              useExport={true}
              exportableTypes={{ PDF: false }}
              export={this.state.export}
              setTableKey={(key: string) => { this.resetFilters(key); }}
              size={"medium"}
              activeReset={this.state.useReset}
            />
          </div>
          <TableConfiguration<P>
            columns={(this.state.proxyColumn ? this.columns : this.columns.filter(value => value.key !== "proxy"))}
            dataSource={this.getFilteredData()}
            subTypeLimit={this.getSubTypeLimit()}
            onChange={(p, f, s, e) => { this.onChange(p, f, s, e); }}
            _key={this.state.key}
          />
        </div>
        <XmModal
          className='xm-hostcfg-modal'
          mask={XmModal.MASK_NOT_CLOSABLE}
          open={this.state.modalVisible}
          onCancel={() => this.setState({ modalVisible: false })}
          onOk={() => {
            this.setState({ saving: true });
            this.deferredSave.reset();
            void this.deferredSave.promise.then(() => {
              this.setState({ modalVisible: false });
              this.init();
            }).finally(() => this.setState({ saving: false }));
            this.formRef.current.submit();
          }}
          okButtonProps={{ loading: this.state.saving }}
          okText='Save'
          destroyOnHidden={true}
          title={<div>
            {this.state.actionName} {this.hwTypeFull?.label} configuration
            <XmHelp title='Installation instructions' style={{ float: 'right', marginRight: '30px' }} href={this.installUrl} />
          </div>}
        >
          <Form
            ref={this.formRef}
            className='xm-form xm-form-space'
            style={{ minHeight: '20em' }}
            initialValues={this.state.cfgInEdit}
            onFinish={(values) => this.saveCfg(values)}
            onFinishFailed={(errorInfo) => this.onFormFinishFailed(errorInfo)}
            onValuesChange={this.debouncedChangeState}
            validateMessages={FormValidateMessages}
            {...BasicFormProps}
          >
            {this.getFormItems(this.state.cfgInEdit)}

            {AbstractDevice.getIgnoreHScard(this.state.cfgInEdit)}
            <Card {...HostCfgCardProps} title="Custom links" extra={<XmHelp href="https://xormon.com/external-links.php" />} styles={{ body: { paddingLeft: '1em' } }} >
              <CustomLinksFormList name="custom_links" required={false} />
            </Card>
          </Form>
        </XmModal>
        <AdvancedSettingsCFG isModalOpen={this.state.isModalOpen} record={this.state.record} setIsModalOpen={this.setIsModalOpen} />
        <ConnectionTestModal cfg={this.state.cfgInEdit} timestamp={this.state.timestamp} />
        <XmModal
          open={this.state.isConnTestOpen}
          destroyOnHidden={true}
          title="Connection Test"
          onCancel={() => this.setState({ isConnTestOpen: false })}
          onOk={() => this.setState({ isConnTestOpen: false })}
          okText="Close"
          cancelButtonProps={{ style: { display: 'none' } }}
          width="50em"
        >
          <ImportConnectionTest vendors={[]} devices={this.state.data?.filter(d => !d.target && !d.disabled && !d.limited)} disableOnFail={false} />
        </XmModal>
      </div>
    );
  }
}
