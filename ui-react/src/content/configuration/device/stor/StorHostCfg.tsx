import { CopyOutlined, DeleteOutlined, EditOutlined, ExportOutlined, PlayCircleOutlined, SettingOutlined, WarningOutlined } from '@ant-design/icons';
import { ClassKey } from "@const/class.constants";
import { ItemCustomLink } from '@dto/customLinks.dto';
import { hasSoftLimitOnly, isOverLimit } from '@dto/util/LicenseUtil';
import { HostCfgDTO } from '@dto/hostCfgResponse.dto';
import { Export } from '@dto/pageResponse.dto';
import { uniqueArrayFilterFce } from "@dto/util/util";
import { VendorWithModelsDTO } from "@dto/vendor.dto";
import { BaseDeviceProps } from '@hostcfgs/deviceProps';
import { ValidateErrorEntity } from '@rc-component/form/es/interface';
import { App, Button, Popconfirm } from 'antd';
import { useForm } from 'antd/es/form/Form';
import { useEffect, useMemo, useState } from 'react';
import { useAppGlobStore } from 'src/appGlobalStore';
import { XmButton } from 'src/component/button/XmButton';
import { XmModal } from 'src/component/modal/XmModal';
import { ColProps } from "src/component/table/tableTypes";
import XmTableUtil from 'src/component/tableUtil/XmTableUtil';
import { useDeviceStore } from 'src/content/configuration/device/stor/deviceStore';
import { ImportConnectionTest } from 'src/content/configuration/exportImport/importRRD/components/importConnectionTest';
import { Label } from 'src/data/Label';
import { useAbortController } from "src/hook/useAbortController";
import { DataService } from 'src/service/data.service';
import { TextUtil } from 'src/util/TextUtil';
import { TableTooltip } from '../../../../component/table/XmTable';
import { Log } from '../../../../service/log.service';
import { Deferred } from '../../../../util/Deferred';
import { GLOB } from '../../../../util/Glob';
import CustomLink from '../../../tools/cmdb/customLinks/CustomLink';
import AdvancedSettingsCFG from '../AdvancedSettingsCFG';
import { deleteHostCfg, fetchData, getHostCfgList, getVendors } from '../ConfigurationService';
import { DeviceType, HostCfgCommon, HostCfgItem } from '../ConfigurationTypes';
import { ConnectionTestModal } from '../ConnectionTest';
import '../HostCfg.less';
import TableConfiguration from '../TableConfiguration';
import { AbstractDevice } from './AbstractDevice';
import { BaseForm, getVendorDeviceLabel } from './BaseForm';

export default function StorHostCfg({ deviceType }: Readonly<DeviceType>) {
  const { modal } = App.useApp();
  const devices = useDeviceStore(s => s.devices);
  const replaceStore = useDeviceStore(s => s.replaceStore);
  const remove = useDeviceStore(s => s.remove);
  const [cfgInTest, setCfgInTest] = useState<HostCfgDTO>();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isConnTestOpen, setIsConnTestOpen] = useState(false);
  const [cfgInAdvanced, setCfgInAdvanced] = useState<HostCfgDTO>();
  const [testTimestamp, setTestTimestamp] = useState(0);
  const [cfgForm] = useForm<HostCfgItem<BaseDeviceProps>>();
  const cfgProps = useMemo<HostCfgCommon>(() => ({ form: cfgForm, onFormFinishFailed, deviceType }), [deviceType]);
  const [vendors, setVendors] = useState<VendorWithModelsDTO[]>([]);
  const { readonly } = GLOB.userInfo;
  const info = useAppGlobStore(state => state.info);
  const classLimit = info.backend.limits[deviceType];
  // LAN soft limits disable the exceeded models in the form; other classes report their soft limit by a dialog on the add button
  const softLimitDisables = deviceType === ClassKey.LAN;

  const isExceeded = (hwType?: string, includeSoft = softLimitDisables) => {
    if (!includeSoft && hasSoftLimitOnly(info.backend.limits, deviceType, hwType)) return false;
    return isOverLimit(info.backend.limits, devices, deviceType, hwType);
  };

  const canAddDevice = useMemo(() => {
    if (!isExceeded()) return true;
    // the hwType is unknown before the form, so any hwType with room keeps the button enabled
    return Object.keys(classLimit?.hwTypes ?? {}).some(hwType => !isExceeded(hwType));
  }, [devices, classLimit]);

  // models of these hwTypes are disabled in the new-device form
  const disabledHwTypes = useMemo(() =>
    [...new Set(vendors.flatMap(v => v.models.map(m => m.hw_type)))].filter(hwType => isExceeded(hwType)),
    [devices, vendors, classLimit]);

  const { signal } = useAbortController();

  const headerLabels = useMemo(() => getHeaderLabels(vendors), [vendors]);

  const proxyColumn = useMemo(() => {
    return devices.filter((item) => item.target).length > 0;
  }, [devices]);

  const [useReset, setUseReset] = useState(false);
  const [key, setKey] = useState<string>(Math.random().toString());
  const [exportProp, setExport] = useState<Export>(exportPropDataFormater(vendors, devices));

  const resetFilters = (key: string) => {
    setKey(key);
    setExport(exportPropDataFormater(vendors, devices));
    setUseReset(false);
  };

  const onChange = (pagination: any, filters: any, sorter: any, extra: any) => {
    if (filters) {
      for (const key in filters) {
        if (filters[key]?.length !== null) {
          setUseReset(true);
          break;
        }
      }
    }

    setExport(exportPropDataFormater(vendors, extra.currentDataSource));
  };

  useEffect(() => {
    reloadDevices();
    return () => {
      replaceStore([]);
    };
  }, [deviceType]);

  useEffect(() => {
    setExport(exportPropDataFormater(vendors, devices));
  }, [devices, vendors]);

  function reloadDevices() {
    void getVendors(deviceType, signal).then(response => {
      setVendors(response.data.data);
    });

    void getHostCfgList(deviceType).then(response => {
      replaceStore(response.data.data.map(cfg => {
        return { ...cfg, key: cfg.hostcfg_id } as HostCfgItem;
      }));
    });

    void DataService.checkVersionReload();
  }

  const removeOneConfiguration = async (cfg: HostCfgItem) => {
    const promise = deleteHostCfg(cfg);
    await promise.then(response => {
      remove(cfg.hostcfg_id);
      Log.info('Successfully removed host configuration ' + cfg.label);
      reloadDevices();
    });
    return promise;
  };

  const testCon = (cfg: HostCfgItem) => {
    setCfgInTest(cfg);
    setTestTimestamp(Date.now());
  };

  function onFormFinishFailed(error: ValidateErrorEntity) {
    Log.error('Form contains error!', error);
    cfgProps.deferred.reject();
  }

  const showModal = (cfg: HostCfgItem) => {
    const mod = modal.confirm({
      className: 'xm-hostcfg-modal',
      icon: null,
      closable: true,
      title: 'Add new device configuration',
      onOk: () => {
        cfgProps.deferred = new Deferred();
        cfgForm.submit();
        void cfgProps.deferred.promise.then(() => reloadDevices());
        return cfgProps.deferred.promise;
      },
      okText: 'Save',
      width: '48em',
    });
    cfgProps.modal = mod;
    mod.update({ content: <BaseForm itemToEdit={cfg} common={cfgProps} devices={devices} vendors={vendors} disabledHwTypes={disabledHwTypes} /> });
  };

  const columns: ColProps<HostCfgItem>[] = ([
    {
      title: headerLabels[0],
      key: 'hostalias',
      filter: { field: ['label'] },
      sorter: (a, b) => GLOB.naturalSort(a.label, b.label),
      render: (value, record) => (!readonly && !record.target)
        ? <a className='d-flex hover-info' title={record.data.description} onClick={() => showModal(record)}>{record.label}</a>
        : <span className='d-flex' title={record.data.description}>{record.label}</span>
    },
    {
      title: headerLabels[1],
      key: 'device',
      //width: '25%',
      filters: devices.filter(uniqueArrayFilterFce((a, b) => a.vendor_key + a.model_key === b.vendor_key + b.model_key))
        .map(dev => ({ text: getVendorDeviceLabel(dev, vendors), value: dev.vendor_key + dev.model_key })),
      onFilter: (value, record) => record.vendor_key + record.model_key === value,
      render: ((value, record) => getVendorDeviceLabel(record, vendors))
    },
    {
      title: headerLabels[2],
      key: 'host',
      render: (value, record) => {
        const hosts = [];
        for (const key in record.data) {
          if (Object.hasOwn(record.data, key) && key.toLowerCase().includes('host')) {
            const element = record.data[key];
            hosts.push(element);
          }
        }
        return hosts.join(', ');
      }
    },
    proxyColumn &&
    {
      title: 'Proxy',
      key: 'host',
      render: (value, record) => record.target ? record.data.sourceAddress : ""
    },
    {
      title: 'Test',
      key: 'test',
      render: (value, record) =>
        <Button
          disabled={readonly || record.target || info?.backend?.demo}
          type='text'
          className='hover-info text-center w-100'
          icon={<PlayCircleOutlined />}
          title="Test connection"
          onClick={() => testCon(record)}
        />
    },
    !GLOB.isProdEnv() && {
      title: 'Fetch',
      key: 'fetch',
      render: (value, record) => <XmButton disabled={(!!(record.target !== undefined && record.target === true))}
        type='text' className='hover-info text-center w-100' icon={<PlayCircleOutlined />} title="Fetch data"
        onClick={() => fetchData(record)} />
    },
    {
      title: 'Mgmt',
      key: 'management',
      render: (value, record) => record.data.managementUrl && GLOB.isSafeUrl(record.data.managementUrl)
        ? <Button
          disabled={readonly}
          type='text'
          className='hover-info text-center w-100'
          icon={<ExportOutlined />}
          title="Management"
          onClick={() => window.open(record.data.managementUrl, '_blank', 'noopener,noreferrer')}
        />
        : null
    },
    {
      title: 'Edit',
      key: 'edit',
      render: (value, record) =>
        <Button
          disabled={readonly || record.target}
          type='text'
          className='hover-info text-center w-100'
          icon={<EditOutlined />}
          title="Edit configuration"
          onClick={() => showModal(record)}
        />
    },
    {
      title: 'Clone',
      key: 'clone',
      render: (value, record) => {
        const limited = isExceeded(record.hw_type, true);
        return <Button
          disabled={readonly || record.target || limited}
          type='text'
          className='hover-info text-center w-100'
          icon={<CopyOutlined />}
          title={limited ? Label.LICENSE_LIMIT : "Clone configuration"}
          onClick={() => showModal({ ...record, hostcfg_id: null, source: record.hostcfg_id })}
        />;
      }
    },
    {
      title: 'Delete',
      key: 'delete',
      render: (value, record) =>
        <Popconfirm
          disabled={readonly}
          okText="Delete"
          title={<span style={{ marginLeft: '0.5em' }}>Delete <strong>{record.label}</strong> configuration? <br />
            {record.target && <span style={{ color: 'red' }}>This configuration is from target proxy! Device should be deleted on target!</span>}</span>}
          onConfirm={() => removeOneConfiguration(record)}
          icon={
            <WarningOutlined style={{ fontSize: '1.5em', top: '0.25em' }} />
          }
        >
          <Button
            disabled={readonly}
            type='text'
            className='hover-danger text-center w-100'
            icon={<DeleteOutlined />}
            title="Delete configuration" />
        </Popconfirm>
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
            setIsModalOpen(true);
            setCfgInAdvanced(record);
          }
          }
          disabled={record.target}
        />
      )
    },
    {
      key: 'links',
      title: 'Links',
      minWidth: '7em',
      render: (_, record) => (
        <span className='xm-custom-links-cell'>
          {(record.custom_links as Omit<ItemCustomLink, 'item'>[] | undefined)?.map(link => <CustomLink key={link.id} {...link} />)}
        </span>
      ),
    },
    {
      key: 'description',
      title: headerLabels[3],
      render: (value, record) => {
        return <TableTooltip title={record.data.description}>{TextUtil.trimEnd(record.data.description, 64)}</TableTooltip>;
      }
    },
  ] as ColProps<HostCfgItem>[]).filter(c => c);

  return (
    <div className='xm-host-cfg'>
      <div className='xm-table-with-toolbar'>
        <div className='xm-host-cfg-buttons'>
          <XmButton disabled={!GLOB.isFreeOrExpiredTrial() && !canAddDevice}
            title={canAddDevice ? null : Label.LICENSE_LIMIT}
            onClick={e => {
              e.stopPropagation();
              if (GLOB.isFreeOrExpiredTrial() && !canAddDevice) {
                AbstractDevice.freeLicenseLimitDialog();
                return;
              }
              const softLimit = classLimit?.softLimit;
              if (!softLimitDisables && softLimit?.exceeded) {
                AbstractDevice.softLimitDialog(softLimit);
                return;
              }
              showModal(null);
            }}>
            Add new device
          </XmButton>
          <XmButton
            style={{ marginLeft: '0.5em' }}
            disabled={devices.length === 0}
            onClick={() => setIsConnTestOpen(true)}
          >
            Connection test all
          </XmButton>
          <XmTableUtil
            useReset={true}
            useExport={true}
            exportableTypes={{ PDF: false }}
            export={exportProp}
            setTableKey={resetFilters}
            size={"medium"}
            activeReset={useReset}
          />
        </div>
        <TableConfiguration
          dataSource={devices}
          columns={columns}
          key={key}
          _key={key}
          onChange={onChange}
        />
      </div>
      <AdvancedSettingsCFG isModalOpen={isModalOpen} record={cfgInAdvanced} setIsModalOpen={setIsModalOpen} />
      <ConnectionTestModal cfg={cfgInTest} timestamp={testTimestamp} />
      <XmModal
        open={isConnTestOpen}
        destroyOnHidden={true}
        title="Connection Test"
        onCancel={() => setIsConnTestOpen(false)}
        onOk={() => setIsConnTestOpen(false)}
        okText="Close"
        cancelButtonProps={{ style: { display: 'none' } }}
        width="50em"
      >
        <ImportConnectionTest vendors={vendors} devices={devices.filter(d => !d.target && !d.disabled && !d.limited)} disableOnFail={false} />
      </XmModal>
    </div>
  );
}

const getHeaderLabels = (vendors: VendorWithModelsDTO[]): [device: string, type: string, hostname: string, desc: string] => {
  return vendors?.[0]?.models?.[0]?.class === ClassKey.SERVERSP ? ["Name", "Type", "Hostname", "Description"] : ["Device", "Type", "Hostname", "Description"];
};

const exportPropDataFormater = (vendors: VendorWithModelsDTO[], values: HostCfgItem[], fileName = "devices_export"): Export => {
  const mapValues = (values: HostCfgItem[]) => {
    return values.map((cfg) => {
      const hosts = [];
      for (const key in cfg.data) {
        if (Object.hasOwn(cfg.data, key) && key.toLowerCase().includes('host')) {
          const element = cfg.data[key];
          hosts.push(element);
        }
      }
      return [
        cfg.label,
        getVendorDeviceLabel(cfg, vendors),
        hosts.join(', '),
        cfg.data.description ? cfg.data.description : "",
      ];
    });
  };

  return {
    fileName,
    method: "POST",
    url: "/api/exporter/v1/values",
    body: {
      headers: getHeaderLabels(vendors),
      values: mapValues(values)
    }
  };
};
