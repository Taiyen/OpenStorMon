import { DeleteOutlined, QuestionCircleOutlined } from '@ant-design/icons';
import { ClassKey } from "@const/class.constants";
import { IHwTypeBase, Subsystem, SubsystemsResponseDTO } from '@dto/architecture.dto';
import { ButtonProps, Divider, Form, FormItemProps, Input, Popconfirm, SelectProps, TreeSelect, TreeSelectProps, Typography } from 'antd';
import { AxiosError, AxiosResponse } from 'axios';
import { useEffect, useState } from 'react';
import { XmButton } from 'src/component/button/XmButton';
import XmSaveButton from 'src/component/saveButton/XmSaveButton';
import { XmSelect } from 'src/component/select/XmSelect';
import { defaultRule } from 'src/component/selectItems/XmRule';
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

  return (
    <Form.Item name='hw_type' rules={[{ required: true }]} data-testid="cg-type-select">
      <XmSelect
        {...rest}
        placeholder='Select type'
        className='xm-borderless'
        onChange={handleChange}
        options={cls === ClassKey.VIRTUALIZATION ? [...options, { value: ClassKey.VIRTUALIZATION, label: 'Cross-platform' }] : options}
      />
    </Form.Item>
  );
}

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
  getSubsPromis: (hwType: string) => PromiseSubs | undefined;
}

export function SubsystemLparSelect({ getSubsPromis }: SubsystemLparSelectProps) {
  const { readonly } = GLOB.userInfo;
  const [isLoading, setIsLoading] = useState(true);
  const form = Form.useFormInstance<FormCg>();
  const hwType = Form.useWatch('hw_type', form);
  const [subsystems, setSubsystems] = useState<Subsystem[]>([]);

  useEffect(() => {
    if (hwType === ACROSS_VALUE.CLASS || !hwType) {
      setIsLoading(false);
      setSubsystems(acrossSubs);
      return;
    }

    getSubsPromis(hwType).then(
      ({ data: { data: subs } }) => setSubsystems(subs),
      (reason: AxiosError) => Log.error(`Failed to get subsystem for hw_type '${hwType}'`, reason)
    ).finally(() => setIsLoading(false));
  }, [hwType]);

  const handleChange = () => {
    form.setFieldValue('rules', [{ ...defaultRule }]);
  };

  return (
    <SubsystemBaseSelect
      loading={isLoading}
      disabled={readonly || !hwType || hwType === ACROSS_VALUE.CLASS}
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
        showSearch
        virtual={false}
        style={{ width: '100%' }}
        dropdownStyle={{ maxHeight: 400, minWidth: 400 }}
        popupMatchSelectWidth={false}
        popupRender={TreeFolderDropDown}
        placeholder="Select menu folder"
        treeData={folders}
        treeNodeFilterProp="titleText"
        disabled={readonly || treeSelectProps?.disabled}
        getPopupContainer={(triggerNode: HTMLElement) => isGroup ? triggerNode.parentElement || document.body : DomUtil.closestScrollable(triggerNode) || document.body}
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