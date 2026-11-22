import { DeleteOutlined, EditOutlined, PlayCircleOutlined } from '@ant-design/icons';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { DeviceGroup } from '@dto/deviceGroupHwAlerting.dto';
import { MailGroup } from '@dto/mailGroup.dto';
import { Button, Popconfirm, Switch, Tooltip } from 'antd';
import { SwitchChangeEventHandler } from 'antd/es/switch';
import axios, { AxiosError } from 'axios';
import { FC, useContext, useEffect, useMemo, useState } from 'react';
import { useAppGlobStore } from 'src/appGlobalStore';
import { getEmailLabelWithShareGroup } from 'src/component/emailGroups/XmEmailGroups';
import { XmHelp } from "src/component/help/XmHelp";
import MiddleEllipsisLabel from 'src/component/select/MiddleEllipsisLabel';
import XmTagReadOnlySelect from 'src/component/select/XmTagReadOnlySelect';
import { XmTableEntry } from 'src/component/table/tableTypes';
import { XmTableScope } from 'src/component/table/XmTable';
import { Log } from 'src/service/log.service';
import { postApi } from 'src/util/apiCalls';
import { GLOB } from 'src/util/Glob';
import { TextUtil } from 'src/util/TextUtil';
import { AlertingGlobalContext } from '../../../Alerting';
import { getIntegrationLabelWithShareGroup, IntegrationTarget } from '../../../AlertingTypes';
import { AlertingHWContext } from '../AlertingHW';
import { DeviceGroupHwAlertingFormBody } from '../AlertingHWForm/AlertingHWForm';

const allHwTypes = GLOB.menuService.hwTypes;
const allClasses = GLOB.menuService.allClasses;


const TARGETS_CHAR_BUDGET = 80;
const TARGET_TAG_OVERHEAD = 4;
const TAG_MAX_WIDTH_CH = 20;

function computeTargetBudget(labels: string[]) {
  const fits = labels.reduce((sum, l) => sum + l.length + TARGET_TAG_OVERHEAD, 0) <= TARGETS_CHAR_BUDGET;
  if (fits) return { visibleCount: labels.length, trimTags: false };
  let usedChars = 0;
  let visibleCount = 0;
  for (const label of labels) {
    usedChars += TextUtil.trimMiddle(label).toString().length + TARGET_TAG_OVERHEAD;
    if (visibleCount && usedChars > TARGETS_CHAR_BUDGET) break;
    visibleCount++;
  }
  return { visibleCount, trimTags: true };
}

const TargetsCell: FC<{ items: { label: string; type: string; }[]; }> = ({ items }) => {
  if (!items.length) return null;
  const typeByLabel = new Map(items.map(item => [item.label, item.type]));
  const labels = items.map(item => item.label).sort((a, b) => GLOB.naturalSort(a, b));
  const { visibleCount, trimTags } = computeTargetBudget(labels);
  return (
    <XmTagReadOnlySelect
      tags={labels}
      maxTagCount={visibleCount}
      optionLabel={label => <MiddleEllipsisLabel label={label} title={label} />}
      tagRender={(props) => {
        if (props.isMaxTag || props.value == null)
          return <span className='ant-select-selection-item'>{props.label}</span>;
        const label = props.value as string;
        const capped = trimTags && label.length > TAG_MAX_WIDTH_CH;
        return (
          <Tooltip title={capped ? `${label} (${typeByLabel.get(label)})` : typeByLabel.get(label)}>
            <span className='ant-select-selection-item' style={trimTags ? { maxWidth: `${TAG_MAX_WIDTH_CH}ch`, overflow: 'hidden' } : undefined}>
              <MiddleEllipsisLabel label={label} />
            </span>
          </Tooltip>
        );
      }}
    />
  );
};

const AlertingHwTable: FC = () => {
  const {
    form,
    setIsEdit,
    setEditedValues,
    setIsModalOpen,
    dataDevices,
    setDataDevices,
    isLoadingData,
    getDataDevice,
  } = useContext(AlertingHWContext);

  const [globCtx] = useContext(AlertingGlobalContext);

  const [tscope] = useState(() => new XmTableScope<DeviceGroup>());

  const [isLoadingSwitchData, setIsLoadingSwitchData] = useState(false);
  const [deviceGroupId, setDeviceGroupId] = useState('');

  const integrationNameById = useMemo(() => {
    const map = new Map<string, string>();
    globCtx.customIntegrations?.forEach(ai => map.set(ai.alerting_integration_id, getIntegrationLabelWithShareGroup(ai)));
    globCtx.zabbixIntegrations?.forEach(zi => map.set(zi.zabbix_integration_id, getIntegrationLabelWithShareGroup(zi)));
    return map;
  }, [globCtx.customIntegrations, globCtx.zabbixIntegrations]);

  const emailGroups = useAppGlobStore(state => state.emailGroups);
  const emailLabelById = useMemo(() => {
    const map = new Map<number, string>();
    emailGroups.forEach(mg => map.set(mg.mail_group_id, getEmailLabelWithShareGroup(mg)));
    return map;
  }, [emailGroups]);
  const getEmailLabel = (mg: MailGroup) => emailLabelById.get(mg.mail_group_id) ?? getEmailLabelWithShareGroup(mg);

  useEffect(() => {
    void getDataDevice();
  }, [getDataDevice]);

  const handleSwitchChange =
    (record: DeviceGroup): SwitchChangeEventHandler =>
      async (checked) => {
        setDeviceGroupId(record.device_group_id);
        setIsLoadingSwitchData(true);

        try {
          const response = await postApi<BasicResponseDTO, { device_group_id: string, enable: boolean; }>(
            `/api/alerting/v1/hw/deviceGroups/enableDisable`,
            { device_group_id: record.device_group_id, enable: checked }
          );
          const { statusCode } = response.data;
          if (statusCode === 200) {
            Log.success(`Device Group ${checked ? 'enabled' : 'disabled'} successfully`);
          }
          const data: DeviceGroup = {
            ...record,
            enabled: checked
          };
          setDataDevices((prev) =>
            tscope
              .updateRow({ ...data, key: record.device_group_id }, prev)
              .map((obj) => ({ ...obj, key: obj.device_group_id }))
          );
        } catch (error) {
          const axiosError = error as AxiosError<BasicResponseDTO>;
          Log.error(axiosError.response.data.message, axiosError);
        } finally {
          setIsLoadingSwitchData(false);
        }
      };

  const handleEdit = (dataObj: DeviceGroup & XmTableEntry) => {
    const rest = dataObj as DeviceGroup;

    setEditedValues(rest);
    const tmpDataObj: DeviceGroupHwAlertingFormBody = {
      ...rest,
      targets: IntegrationTarget.toTargets(rest.integrations).concat(rest.mailGroups?.map((obj) => +obj.mail_group_id)),
      regex: rest?.regex,
      items: rest?.items?.map(obj => obj.item_id),
      exclude_items: rest?.exclude_items?.map(obj => obj.item_id),
      exclude_regex: rest?.exclude_regex,
      isUserGroup: !!rest.group?.group_id,
      group: rest.group,
    };
    form.setFieldsValue(tmpDataObj);
    setIsEdit(true);
    setIsModalOpen(true);
  };

  const handleDelete = async ({ device_group_id }: DeviceGroup) => {
    try {
      await axios.delete(`/api/alerting/v1/hw/deviceGroups/${device_group_id}`);
      await getDataDevice();
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      Log.error(axiosError.response.data.message, axiosError);
    }
  };

  const handleTest = async ({ device_group_id }: DeviceGroup) => {
    try {
      await axios.post<BasicResponseDTO>(`/api/alerting/v1/hwevent/${device_group_id}/test`);
      Log.success('Test alerts sent');
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      Log.error(axiosError.response.data.message, axiosError);
    }
  };

  return (
    <div className='xm-alerting-table-block'>
      <div className='xm-alerting-buttons-header'>
        <Button
          onClick={() => {
            setIsEdit(false);
            setIsModalOpen(true);
          }}
        >
          New HW Alert
        </Button>
        <XmHelp href='https://xormon.com/alerting.php#Event' />
      </div>
      <tscope.XmTable
        dataSource={dataDevices}
        loading={isLoadingData}
        pagination={false}
        fillHeight
      >
        <tscope.Col
          title='Group Name'
          dataIndex='label'
          minWidth={150}
          filter={{ field: ['label'] }}
          sorter={(a, b) => GLOB.naturalSort(a.label, b.label)}
        />
        <tscope.Col
          title='Class / HW Type'
          minWidth='17em'
          align='center'
          filter={{ field: ['class'] }}
          onFilter={(value, record, isCaseSensitive, isRegex) => {
            const classLabel = allClasses?.find((c) => c?.class === record?.class)?.title ?? 'All';
            const hwTypeLabel = allHwTypes?.find((c) => c?.hw_type === record?.hw_type)?.label;
            return TextUtil.matchFilter(`${classLabel} / ${hwTypeLabel ?? 'All'}`, value.toString(), isCaseSensitive, isRegex);
          }}
          render={(_, record) => {
            const classLabel = allClasses?.find((c) => c?.class === record?.class)?.title;
            const hwTypeLabel = allHwTypes?.find((c) => c?.hw_type === record?.hw_type)?.label;
            return (
              <span>
                {classLabel ? `${classLabel}` : 'All'} {hwTypeLabel ? ` / ${hwTypeLabel}` : '/ All'}
              </span>
            );
          }}
        />
        <tscope.Col
          title='Targets'
          minWidth='30em'
          align='center'
          filter={{ field: ['integrations'] }}
          onFilter={(value, record, isCaseSensitive, isRegex) => {
            const text = IntegrationTarget.toLabels(record.integrations, integrationNameById).concat(record?.mailGroups?.map(mg => getEmailLabel(mg))).join(', ');
            return TextUtil.matchFilter(text, value.toString(), isCaseSensitive, isRegex);
          }}
          render={(_, record) => {
            const tagged = IntegrationTarget.toTaggedLabels(record.integrations, integrationNameById);
            const emailItems = record?.mailGroups?.map(mg => ({ label: getEmailLabel(mg), type: 'Email group' })) ?? [];
            return <TargetsCell items={[...tagged, ...emailItems]} />;
          }}
        />
        <tscope.Col
          title='Group Shared'
          minWidth={130}
          align='center'
          filter={{ field: ['group'] }}
          onFilter={(value, record, isCaseSensitive, isRegex) =>
            TextUtil.matchFilter(record.group?.name ?? '', value.toString(), isCaseSensitive, isRegex)
          }
          render={(_, record) => record.group?.name ?? '—'}
          sorter={(a, b) => GLOB.naturalSort(a.group?.name ?? '', b.group?.name ?? '')}
        />
        <tscope.Col
          title='Enabled'
          minWidth='5em'
          align='center'
          render={(_, record) => (
            <div style={{ textAlign: 'center' }}>
              <Switch
                size='small'
                checked={record?.enabled}
                onChange={handleSwitchChange(record)}
                loading={record?.device_group_id === deviceGroupId ? isLoadingSwitchData : false}
              />
            </div>
          )}
        />
        <tscope.Col
          title='Actions'
          key='actions'
          minWidth={100}
          align='center'
          render={(_, record) => (
            <div style={{ textAlign: 'center' }}>
              <Button
                title='Edit alert'
                type='text'
                className='hover-info'
                icon={<EditOutlined />}
                onClick={() => handleEdit(record)}
              />
              <Popconfirm
                title={
                  <span>
                    Delete alert <strong>{record.label}</strong>?
                    <br />
                  </span>
                }
                placement='left'
                onConfirm={() => handleDelete(record)}
              >
                <Button
                  className='hover-danger'
                  type='text'
                  icon={<DeleteOutlined />}
                  title='Delete alert group'
                />
              </Popconfirm>
              <Button
                type='text'
                icon={
                  <Tooltip title='Send test alerts (sends alert for all devices on all mails and integrations in this group)'>
                    <PlayCircleOutlined />
                  </Tooltip>
                }
                onClick={() => handleTest(record)}
              />
            </div>
          )}
        />
      </tscope.XmTable>
    </div>
  );
};

export default AlertingHwTable;
