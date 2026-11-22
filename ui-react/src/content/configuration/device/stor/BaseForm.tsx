import { ClassKey } from "@const/class.constants";
import { HwTypeKey } from "@const/hwTypeKey.constants";
import { VendorModelKey } from "@dto/hostCfgResponse.dto";
import { VendorModelDTO, VendorWithModelsDTO } from "@dto/vendor.dto";
import { BaseDeviceProps } from "@hostcfgs/deviceProps";
import { Card, Checkbox, Form, Input } from "antd";
import { RuleObject } from "antd/es/form";
import { StoreValue } from "antd/es/form/interface";
import { DefaultOptionType } from "antd/es/select";
import { AxiosError } from "axios";
import { debounce, merge } from "lodash-es";
import { FC, useCallback, useEffect, useRef, useState } from "react";
import { XmHelp } from "src/component/help/XmHelp";
import { XmSelect } from "src/component/select/XmSelect";
import { useDeviceStore } from "src/content/configuration/device/stor/deviceStore";
import { Const } from "src/data/Const";
import { Label } from "src/data/Label";
import { BasicFormProps, HostCfgCardProps } from "src/data/props";
import { Log } from "src/service/log.service";
import { GLOB } from "src/util/Glob";
import { nameof } from "ts-simple-nameof";
import CustomLinksFormList from "../../../tools/cmdb/customLinks/CustomLinksFormList";
import { createHostCfg, updateHostCfg } from "../ConfigurationService";
import { DeviceType, HostCfgDialogProps, HostCfgItem } from "../ConfigurationTypes";
import { AbstractDevice } from "./AbstractDevice";
import { HwTypeStatic, deviceHwType } from "./deviceRegister";

//do not remove, invokes vendor decorators
export * as data from "src/data/Vendor";

const VEN_DEV_SEP = '__';

function getAllowedVendorStorOptions(vendors: VendorWithModelsDTO[]) {
  return vendors.filter(v => GLOB.menuService.hwTypes.some(ht => v.models.some(m => m.hw_type === ht.hw_type)));
}

function getVendorSanLanOptions(vendors: VendorWithModelsDTO[], deviceType: DeviceType['deviceType'], disabledHwTypes: string[]): DefaultOptionType[] {
  return getAllowedVendorStorOptions(vendors)
    .sort((a, b) => a.vendor_label.localeCompare(b.vendor_label)).flatMap(v => v.models
      .filter(m => GLOB.menuService.hwTypes.some(ht => m.hw_type === ht.hw_type))
      .sort((a, b) => a.label.localeCompare(b.label))
      .map(m => getModelOption(v, m, disabledHwTypes, (withVendorPrefix(deviceType, v, m) ? (v.vendor_label + ' ') : '') + m.label)));
}

/** SAN models get the vendor prefix; LAN models carry it in their own label, except F5 ("F5 Big-IP"). */
function withVendorPrefix(deviceType: DeviceType['deviceType'], vendor: VendorWithModelsDTO, model: VendorModelDTO) {
  if (model.hw_type === HwTypeKey.F5LOADBALANCER) return true;
  return deviceType === ClassKey.SAN && vendor.vendor_label !== model.label;
}

function getVenDevKey(vendor_key: string, model_key: string) {
  return vendor_key + VEN_DEV_SEP + model_key;
}

function getModelOption(vendor: VendorWithModelsDTO, model: VendorModelDTO, disabledHwTypes: string[], label = model.label): DefaultOptionType {
  const limited = disabledHwTypes.includes(model.hw_type);
  return { value: getVenDevKey(vendor.vendor_key, model.model_key), label, disabled: limited, title: limited ? Label.LICENSE_LIMIT : undefined };
}

function getVendorStorageOptions(vendors: VendorWithModelsDTO[], disabledHwTypes: string[]): DefaultOptionType[] {
  return getAllowedVendorStorOptions(vendors)
    .sort((a, b) => a.vendor_label.localeCompare(b.vendor_label)).map(v => ({
      label: v.vendor_label,
      options: v.models.filter(m => GLOB.menuService.hwTypes.some(ht => m.hw_type === ht.hw_type))
        .sort((a, b) => a.label.localeCompare(b.label))
        .map(m => getModelOption(v, m, disabledHwTypes)),
    }));
}

function getVendorOptions(deviceType: DeviceType['deviceType'], vendors: VendorWithModelsDTO[], disabledHwTypes: string[] = []) {
  if ([ClassKey.LAN, ClassKey.SAN].includes(deviceType))
    return getVendorSanLanOptions(vendors, deviceType, disabledHwTypes);

  return getVendorStorageOptions(vendors, disabledHwTypes);
}

function parseVendorModelKey(key: string) {
  const [vendor_key, model_key] = key.split(VEN_DEV_SEP);
  return { vendor_key, model_key };
}

function findVendorDevice({ vendor_key, model_key }: VendorModelKey, vendors: VendorWithModelsDTO[]) {
  if (!vendor_key || !model_key) return;
  const vendor = vendors?.find(v => v.vendor_key === vendor_key);
  const device = vendor?.models.find(m => m.model_key === model_key);
  return { vendor, device };
}

export function getVendorDeviceLabel(hostCfg: HostCfgItem, vendors: VendorWithModelsDTO[]) {
  const vd = findVendorDevice(hostCfg, vendors);
  if (!vd) return `Missing vendor/model: ${hostCfg?.vendor_key}/${hostCfg?.model_key}`;
  return vd.vendor?.vendor_label + (vd.device?.label ? (" " + vd.device.label) : "");
}

export const BaseForm: FC<HostCfgDialogProps> = ({ vendors, disabledHwTypes, ...props }) => {
  const { itemToEdit, common, devices } = props;

  const add = useDeviceStore(s => s.add);
  const replace = useDeviceStore(s => s.replace);
  const deviceRef = useRef<AbstractDevice<BaseDeviceProps>>(undefined);
  const [DeviceCmp, setDeviceCmp] = useState<{ Cls: HwTypeStatic<AbstractDevice<BaseDeviceProps, unknown>>; }>();
  const [state, setState] = useState<HostCfgItem>(() => {
    if (itemToEdit) {
      if (itemToEdit.custom_links.length)
        return itemToEdit;

      return { ...itemToEdit, custom_links: [] };
    }

    const newHostCfgItem = new HostCfgItem();
    return { ...newHostCfgItem, custom_links: [] };
  });

  const [debouncedRemoveWhitespace] = useState(() => debounce(AbstractDevice.removeWhitespace, Const.TIMEOUT_DEBOUNCE_SHORT));
  const debouncedNameCheck = useCallback(GLOB.debounceAsync((rule: RuleObject, value: StoreValue) => {
    if (isEdit() && itemToEdit.label === value) return Promise.resolve();
    if (devices.some(cfg => cfg.label === value)) {
      const msg = `Name ${value} is already in use!`;
      Log.warn(msg);
      return Promise.reject(new Error(msg));
    }
    return Promise.resolve();
  }, Const.TIMEOUT_DEBOUNCE_LONG), []);

  useEffect(() => {
    common.form.resetFields();
    if (itemToEdit) {
      onDeviceChange(getVenDevKey(itemToEdit.vendor_key, itemToEdit.model_key));
    }
    return () => {
      debouncedRemoveWhitespace.cancel();
    };
  }, []);

  function saveCfg() {
    let cfg = common.form.getFieldsValue(true) as HostCfgItem;
    cfg.custom_links = cfg.custom_links.filter(link => link.label && link.url);
    if (isEdit()) {
      cfg = { ...itemToEdit, ...cfg };
      cfg.data.updated = Date.now();
      delete cfg.key;
      updateHostCfg(cfg).then(response => {
        replace(cfg);
        common.deferred.resolve();
        Log.info(`Configuration ${cfg.label} updated.`);
      }, (reason: AxiosError) => common.deferred.reject());
    }
    else {
      cfg.hw_type = deviceRef.current.getNewHwType();
      cfg.data.created = Date.now();
      cfg.data.updated = null;
      const { vendor_key, model_key } = parseVendorModelKey(cfg.data.device);
      cfg.vendor_key = vendor_key;
      cfg.model_key = model_key;
      createHostCfg(cfg).then(response => {
        const created = response.data.data;
        add({ ...created, key: created.hostcfg_id } as HostCfgItem);
        common.deferred.resolve();
        Log.info(`Configuration ${created.label} created.`);
        AbstractDevice.newDataDialog();
      }, (reason: AxiosError) => common.deferred.reject());
    }
  }

  function isEdit() {
    return !!itemToEdit?.hostcfg_id;
  }

  function path(selector: (props: HostCfgItem) => unknown) {
    return nameof<HostCfgItem>(selector).split('.');
  }

  function onDeviceChange(value: string, option?: DefaultOptionType | DefaultOptionType[]) {
    const venDev = findVendorDevice(parseVendorModelKey(value), vendors);
    common.modal.update({
      title: <span>
        {isEdit() ? 'Edit ' + getVendorDeviceLabel(itemToEdit, vendors) : `Add new ${venDev.vendor.vendor_label} device configuration`}
        <XmHelp title='Installation instructions' style={{ float: 'right', marginRight: '20px' }} href={venDev.device.help_url} />
      </span>
    });
    const Cmp = deviceHwType[venDev.device.hw_type];
    setDeviceCmp({ Cls: Cmp });
  }

  function onValuesChange(changedValues: Partial<HostCfgItem>) {
    const host: {
      name: string[];
      value: string;
    } = AbstractDevice.findKey(changedValues, 'host', []);
    if (host) {
      debouncedRemoveWhitespace(host.value, host.name, common.form);
    }
    setState(common.form.getFieldsValue(true) as HostCfgItem);
  }

  return <Form className='xm-form xm-form-space' style={{ minHeight: '20em' }} form={common.form} initialValues={state}
    onFinish={saveCfg} onFinishFailed={common.onFormFinishFailed} onValuesChange={onValuesChange} {...BasicFormProps}>

    <Card {...HostCfgCardProps} title="Common options"
      extra={<Form.Item labelCol={{ span: 19 }} wrapperCol={{ span: 5 }} label="Disabled" name={path(t => t.disabled)}
        valuePropName="checked" style={{ marginLeft: '1em', marginBottom: 0 }}>
        <Checkbox />
      </Form.Item>}
    >
      <Form.Item label="Device alias" name="label" rules={[{ required: true, whitespace: true },
      {
        validator: debouncedNameCheck
      },
      GLOB.TitleCharactersValidatorRule,
      ]}>
        <Input />
      </Form.Item>

      <Form.Item label="Description" name={path(t => t.data.description)}>
        <Input />
      </Form.Item>

      <Form.Item label="Management URL" name={path(t => t.data.managementUrl)} rules={[{ pattern: GLOB.URL_PATTERN, message: "Management URL is not valid" }]}>
        <Input type="url" />
      </Form.Item>

      <Form.Item label="Vendor device" name={path(t => t.data.device)} rules={[{ required: true }]}>
        <XmSelect ignoreReadonly disabled={!!itemToEdit} onChange={onDeviceChange}
          showSearch={{
            filterOption: (input, option) => (option.label as string)?.toString().toLowerCase().includes(input.toLowerCase())
          }}
          options={getVendorOptions(common.deviceType, vendors, isEdit() ? [] : disabledHwTypes)}
        />
      </Form.Item>

    </Card>

    {DeviceCmp?.Cls && <DeviceCmp.Cls ref={
      r => {
        if (!r || r === deviceRef.current) return;

        if (!itemToEdit?.hostcfg_id) {
          let merged = itemToEdit;
          const created = r.createItem();
          if (itemToEdit) { // clone
            merged = merge({}, created, itemToEdit);
          } else {
            const fields = common.form.getFieldsValue();
            merged = merge({}, fields, { ...created, data: { ...created.data } });
          }
          setState(merged);
          setTimeout(() => {
            common.form.resetFields();
            common.form.setFieldsValue(merged);
          });
        }

        deviceRef.current = r;
      }
    } cfg={state} form={common.form} editing={isEdit()} />
    }

    {AbstractDevice.getIgnoreHScard(state)}
    <Card {...HostCfgCardProps} title="Custom links" styles={{ body: { paddingLeft: '1em' } }} extra={<XmHelp href="https://xormon.com/external-links.php" />}>
      <CustomLinksFormList name="custom_links" required={false} />
    </Card>
  </Form>;
};