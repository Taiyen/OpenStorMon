import { DeleteOutlined, QuestionCircleOutlined } from '@ant-design/icons';
import { ClassKey } from "@const/class.constants";
import { IHwTypeBase, Subsystem, SubsystemsResponseDTO } from '@dto/architecture.dto';
import { ButtonProps, Divider, Form, FormInstance, FormItemProps, Input, Popconfirm, SelectProps, TreeSelect, TreeSelectProps, Typography } from 'antd';
import { AxiosError, AxiosResponse } from 'axios';
import { useEffect, useState } from 'react';
import { XmButton } from 'src/component/button/XmButton';
import XmSaveButton from 'src/component/saveButton/XmSaveButton';
import { CROSS_PLATFORM_LABEL, XmHwTypeSelect } from 'src/component/select/XmHwTypeSelect';
import { XmSelect } from 'src/component/select/XmSelect';
import { defaultRule } from 'src/component/selectItems/XmRule';
import { isLegacyLanSelection } from 'src/data/Class';
import { Log } from 'src/service/log.service';
import { DomUtil } from 'src/util/DomUtil';
import { GLOB } from 'src/util/Glob';
import { CustomFolderContextMenu, MenuDataNode } from './CustomFolderContextMenu';
import { FormCg, IndexedCustomGroup } from "./cgTypes";

const { Text } = Typography;

export function LabelInput() {
  const { readonly } = GLOB.userInfo;
  const [isVisibleValidMessage, setIsVisibleValidMessage] = useState(true);
  const regex = /^[a-zA-Z0-9_&@,.À-ÖØ-öø-ÿěščřžýáíéúůňďťĚŠČŘŽÝÁÍÉÚŮŇĎŤа-яА-ЯІі\s-]+$/;
  const handleChangeInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { value: InputValue } = e.target;
    if (regex.test(InputValue)) {
      setIsVisibleValidMessage(true);
    } else {
      setIsVisibleValidMessage(false);
    }
  };
  return (
    <>
      <Form.Item name='label' rules={[
        GLOB.TitleCharactersValidatorRule,
        { required: true, whitespace: true }
      ]}>
        <Input
          data-testid="cg-name-input"
          disabled={readonly}
          style={{ minWidth: 310 }}
          placeholder='Group name'
          className='xm-borderless'
          onChange={(e) => handleChangeInput(e)}
        />
      </Form.Item>
      {!isVisibleValidMessage ?
        <Text type="danger">Valid characters: alphanumeric with diacritic - _ & @ , . </Text> : null}
    </>
  );
}

interface HwTypeSelectProps extends SelectProps {
  cls: string;
  hwTypes: IHwTypeBase[];
}

export function HwTypeSelect({ cls, hwTypes, ...rest }: HwTypeSelectProps) {
  const form = Form.useFormInstance<FormCg>();
  const handleChange = (value: string) => {
    form.setFields([
      {
        name: 'subsystem',
        value: undefined
      },
      {
        name: 'rules',
        value: [{ ...defaultRule }]
      }
    ]);

    if (value === ACROSS_VALUE.CLASS)
      form.setFieldValue('subsystem', ACROSS_VALUE.SUBSYSTEM);
  };

  const options = hwTypes?.map(({ label, hw_type: value }) => ({
    label,
    value
  })) ?? [];

  if (cls === ClassKey.LAN)
    return (
      <Form.Item name='hw_type' rules={[({ getFieldValue }) => ({ required: !getFieldValue('custom_group_id') })]} data-testid="cg-type-select">
        <LegacyHwTypeSelect
          {...rest}
          cls={cls}
          placeholder='Select type'
          className='xm-borderless'
          onChange={handleChange}
          options={options}
        />
      </Form.Item>
    );

  return (
    <Form.Item name='hw_type' rules={[{ required: true }]} data-testid="cg-type-select">
      <XmSelect
        {...rest}
        placeholder='Select type'
        className='xm-borderless'
        onChange={handleChange}
        options={cls === ClassKey.VIRTUALIZATION ? [...options, { value: ClassKey.VIRTUALIZATION, label: CROSS_PLATFORM_LABEL }] : options}
      />
    </Form.Item>
  );
}

function LegacyHwTypeSelect({ cls, value, ...rest }: SelectProps<string> & { cls: string; }) {
  const form = Form.useFormInstance<FormCg>();

  return <XmHwTypeSelect {...rest} value={value} legacyCls={isLegacyCg(form) ? cls : undefined} />;
}

const isLegacyCg = (form: FormInstance<FormCg>) => isLegacyLanSelection(form.getFieldsValue(true));

interface SubsystemSelectProps {
  subsystems?: Subsystem[];
}

export function SubsystemSelect({ subsystems: subsystemProp }: SubsystemSelectProps) {
  const form = Form.useFormInstance<FormCg>();

  const handleChange = () => {
    form.setFieldValue('rules', [{ ...defaultRule }]);
  };

  return (
    <SubsystemBaseSelect
      onChange={handleChange}
      options={subsystemProp?.map(({ label, subsystem: value }) => ({ label, value }))}
    />
  );
}

export const ACROSS_VALUE = {
  CLASS: 'virtualization',
  SUBSYSTEM: 'vm'
} as const;

export type PromiseSubs = Promise<AxiosResponse<SubsystemsResponseDTO>>;
const acrossSubs: Subsystem[] = [{ subsystem: ACROSS_VALUE.SUBSYSTEM, label: 'VM' }];
interface SubsystemLparSelectProps {
  loadedSubsystems?: Record<string, Subsystem[]>;
  getSubsPromis: (hwType: string) => PromiseSubs | undefined;
  classSubsystems?: Subsystem[];
}

export function SubsystemLparSelect({ loadedSubsystems, getSubsPromis, classSubsystems }: SubsystemLparSelectProps) {
  const { readonly } = GLOB.userInfo;
  const form = Form.useFormInstance<FormCg>();
  const hwType: string = Form.useWatch('hw_type', form) ?? form.getFieldValue('hw_type');
  const [fetched, setFetched] = useState<Record<string, Subsystem[]>>({});
  const isAcross = !classSubsystems && (!hwType || hwType === ACROSS_VALUE.CLASS);
  const isMissingHwType = !!classSubsystems && !hwType;
  const isLegacy = isMissingHwType && isLegacyCg(form);
  const subsystems = isAcross ? acrossSubs : isMissingHwType ? (isLegacy ? classSubsystems : []) : loadedSubsystems?.[hwType] ?? fetched[hwType];

  useEffect(() => {
    if (subsystems)
      return;

    getSubsPromis(hwType)?.then(
      ({ data: { data: subs } }) => setFetched(prev => ({ ...prev, [hwType]: subs })),
      (reason: AxiosError) => {
        Log.error(`Failed to get subsystem for hw_type '${hwType}'`, reason);
        setFetched(prev => ({ ...prev, [hwType]: [] }));
      }
    );
  }, [hwType]);

  const handleChange = () => {
    form.setFieldValue('rules', [{ ...defaultRule }]);
  };

  return (
    <SubsystemBaseSelect
      loading={!subsystems}
      disabled={readonly || isAcross || isMissingHwType && !isLegacy}
      onChange={handleChange}
      options={subsystems?.map(({ label, subsystem: value }) => ({ label, value }))}
    />
  );
}

const SubsystemBaseSelect = (props: SelectProps) => (
  <Form.Item name='subsystem' rules={[{ required: true }]} data-testid="cg-subsystem-select">
    <XmSelect
      {...props}
      className='xm-borderless'
      placeholder='Select subsystem'
    />
  </Form.Item>
);

interface FolderSelectProps extends FormItemProps {
  folders: MenuDataNode[];
  treeSelectProps?: TreeSelectProps;
  isGroup?: boolean;
}

export function FolderSelect({ folders, treeSelectProps, isGroup, ...rest }: FolderSelectProps) {
  const { readonly } = GLOB.userInfo;

  return (
    <Form.Item {...rest}>
      <TreeSelect
        treeDefaultExpandedKeys={[CustomFolderContextMenu.ROOT]}
        {...treeSelectProps}
        className='xm-borderless'
        virtual={false}
        style={{ width: '100%' }}
        styles={{ popup: { root: { maxHeight: 400, minWidth: 400 } } }}
        popupMatchSelectWidth={false}
        popupRender={TreeFolderDropDown}
        placeholder="Select menu folder"
        treeData={folders}
        showSearch={{ treeNodeFilterProp: 'titleText' }}
        disabled={readonly || treeSelectProps?.disabled}
        getPopupContainer={isGroup
          ? (triggerNode: HTMLElement) => triggerNode.parentElement || document.body
          : DomUtil.getPopupContainer}
      />
    </Form.Item>
  );
}

function TreeFolderDropDown(menu: React.ReactElement) {
  return <div>
    {menu}
    <Divider style={{ margin: '12px 0' }} />
    <div style={{ margin: '0 0.5em' }}>Right click to create/delete menu folders.</div>
  </div>;
}

export function ActionsBts(props: ButtonProps) {
  // react compiler cannot track form.isFieldsTouched()
  'use no memo';
  const form = Form.useFormInstance<FormCg>();

  // cache any form change and rerender
  const label = Form.useWatch('label', form);
  Form.useWatch('hw_type', form);
  Form.useWatch('subsystem', form);
  Form.useWatch('custom_group_folder_id', form);
  Form.useWatch('rules', form);
  const cgId = (form.getFieldsValue(true) as IndexedCustomGroup).custom_group_id;

  const { readonly } = GLOB.userInfo;
  return <>
    <XmSaveButton
      type='text'
      htmlType='submit'
      title='Save custom group'
      className={!readonly && 'hover-info'}
      isTouched={form.isFieldsTouched() || !cgId}
      onClick={form.submit}
    />
    <Popconfirm
      title={`Delete ${label}`}
      icon={<QuestionCircleOutlined />}
      onConfirm={props.onClick}
      disabled={readonly}
    >
      <XmButton type='text' className={!readonly && 'hover-danger'} title="Delete" icon={<DeleteOutlined />} />
    </Popconfirm>
  </>;
}