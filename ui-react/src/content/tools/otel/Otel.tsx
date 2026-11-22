import { DeleteOutlined, EditOutlined, PlayCircleOutlined, PlusOutlined } from '@ant-design/icons';
import { ClassesResponseDTO } from '@dto/architecture.dto';
import { OtelDestinationDetail, OtelPlatformPreset } from '@dto/otel.dto';
import { Button, Flex, Popconfirm, Switch, Typography } from 'antd';
import axios, { AxiosError } from 'axios';
import { useCallback, useEffect, useState } from 'react';
import { useAppGlobStore } from 'src/appGlobalStore';
import { XmButton } from 'src/component/button/XmButton';
import { XmHelp } from 'src/component/help/XmHelp';
import { formatRuleDataForApi, validRule } from 'src/component/selectItems/XmRule';
import { XmSpinner } from 'src/component/spinner/XmSpinner';
import { ColProps } from 'src/component/table/tableTypes';
import { XmTableScope } from 'src/component/table/XmTable';
import { API_URL } from 'src/data/Api';
import { Log } from 'src/service/log.service';
import { GLOB } from 'src/util/Glob';
import { OtelConnectionTestModal } from './components/OtelConnectionTest';
import OtelDestinationModal from './components/OtelDestinationModal';
import {
  createOtelDestination,
  deleteOtelDestination,
  getOtelDestinations,
  getOtelLicensedTechnologies,
  getOtelPlatforms,
  setOtelDestinationEnabled,
  updateOtelDestination,
} from './helpers/OtelAPI';
import useOtelArchitecture from './hook/useOtelArchitecture';
import { ClassOption, OtelDestinationFormValues } from './interface/iOtel';
import './Otel.less';

const { Text } = Typography;

export default function Otel() {
  const [tscope] = useState(() => new XmTableScope<OtelDestinationDetail>('plain'));
  const [destinations, setDestinations] = useState<OtelDestinationDetail[]>([]);
  const [platforms, setPlatforms] = useState<OtelPlatformPreset[]>([]);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingPlatforms, setIsLoadingPlatforms] = useState(true);
  const [isLoadingClasses, setIsLoadingClasses] = useState(true);
  const architecture = useOtelArchitecture();
  const [licensed, setLicensed] = useState<string[]>([]);
  const [isLoadingLicensed, setIsLoadingLicensed] = useState(true);
  const [editing, setEditing] = useState<OtelDestinationDetail>(undefined);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [togglingId, setTogglingId] = useState<string>(undefined);
  const [testing, setTesting] = useState<OtelDestinationDetail>(undefined);
  const [testTimestamp, setTestTimestamp] = useState(0);
  const { readonly } = GLOB.userInfo;

  const info = useAppGlobStore((state) => state.info);
  const isPremium = info?.backend?.premium?.valid ? true : false;

  const loadDestinations = useCallback(() => {
    setIsLoading(true);
    getOtelDestinations()
      .then(setDestinations)
      .catch((error: AxiosError) => Log.error('Failed to load OTel destinations', error))
      .finally(() => setIsLoading(false));
  }, []);

  useEffect(() => {
    if (isPremium) {
      loadDestinations();
    }
  }, [isPremium, loadDestinations]);

  useEffect(() => {
    if (!isPremium) {
      return;
    }

    getOtelLicensedTechnologies()
      .then(setLicensed)
      .catch((error: AxiosError) => Log.error('Failed to load licensed technologies', error))
      .finally(() => setIsLoadingLicensed(false));

    getOtelPlatforms()
      .then(setPlatforms)
      .catch((error: AxiosError) => Log.error('Failed to load OTel platforms', error))
      .finally(() => setIsLoadingPlatforms(false));

    const controller = new AbortController();
    axios
      .get<ClassesResponseDTO>(`${API_URL.ARCHITECTURE}/classes?active=true`, { signal: controller.signal })
      .then((response) => setClasses((response.data.data ?? []) as unknown as ClassOption[]))
      .catch((error: AxiosError) => Log.error('Failed to load classes', error))
      .finally(() => setIsLoadingClasses(false));

    return () => controller.abort();
  }, [isPremium]);

  const handleSave = async (values: OtelDestinationFormValues) => {
    const payload = {
      label: values.label,
      platform: values.platform,
      endpoint: values.endpoint,
      api_token: values.api_token ? values.api_token : undefined,
      enabled: values.enabled,
      interval_minutes: values.interval_minutes,
      selections: (values.selections ?? []).map((selection) => ({
        class: selection.class,
        hw_type: selection.hw_type,
        subsystem: selection.subsystem,
        granularity: selection.granularity,
        metrics: selection.metrics ?? [],
        configuration: selection.configuration?.length ? selection.configuration : undefined,
        enabled: selection.enabled,
        custom_group_id: selection.custom_group_id,
        groups: (selection.groups ?? []).filter(validRule).map(formatRuleDataForApi) as never,
      })),
    };

    try {
      if (values.otel_destination_id) {
        await updateOtelDestination(values.otel_destination_id, payload);
        Log.info(`OTel destination '${values.label}' updated`);
      } else {
        await createOtelDestination(payload);
        Log.info(`OTel destination '${values.label}' created`);
      }
      loadDestinations();
    } catch (error) {
      const axiosError = error as AxiosError<{ message?: string; }>;
      Log.error(axiosError.response?.data?.message ?? 'Failed to save OTel destination', axiosError);
      throw error;
    }
  };

  const handleToggleEnabled = async (destination: OtelDestinationDetail, enabled: boolean) => {
    setTogglingId(destination.otel_destination_id);
    setDestinations((current) =>
      current.map((entry) =>
        entry.otel_destination_id === destination.otel_destination_id ? { ...entry, enabled } : entry
      )
    );

    try {
      await setOtelDestinationEnabled(destination.otel_destination_id, enabled);
      Log.info(`OTel destination '${destination.label}' ${enabled ? 'enabled' : 'disabled'}`);
    } catch (error) {
      const axiosError = error as AxiosError<{ message?: string; }>;
      Log.error(axiosError.response?.data?.message ?? 'Failed to change OTel destination state', axiosError);
      setDestinations((current) =>
        current.map((entry) =>
          entry.otel_destination_id === destination.otel_destination_id
            ? { ...entry, enabled: !enabled }
            : entry
        )
      );
    } finally {
      setTogglingId(undefined);
    }
  };

  const handleDelete = async (destination: OtelDestinationDetail) => {
    try {
      await deleteOtelDestination(destination.otel_destination_id);
      Log.info(`OTel destination '${destination.label}' deleted`);
      loadDestinations();
    } catch (error) {
      const axiosError = error as AxiosError<{ message?: string; }>;
      Log.error(axiosError.response?.data?.message ?? 'Failed to delete OTel destination', axiosError);
    }
  };

  const platformLabel = (platform: string) =>
    platforms.find((entry) => entry.platform === platform)?.label ?? platform;

  const columns: ColProps<OtelDestinationDetail>[] = [
    {
      title: 'Label',
      dataIndex: 'label',
      key: 'label',
      sorter: (a, b) => GLOB.naturalSort(a.label, b.label),
      filter: { field: ['label'] },
    },
    {
      title: 'Platform',
      dataIndex: 'platform',
      key: 'platform',
      sorter: (a, b) => GLOB.naturalSort(a.platform, b.platform),
      filter: { field: ['platform'] },
      render: (_, record) => platformLabel(record.platform),
    },
    {
      title: 'Endpoint',
      dataIndex: 'endpoint',
      key: 'endpoint',
      sorter: (a, b) => GLOB.naturalSort(a.endpoint, b.endpoint),
      filter: { field: ['endpoint'] },
      overflowModal: true,
    },
    {
      title: 'Interval',
      dataIndex: 'interval_minutes',
      key: 'interval_minutes',
      sorter: (a, b) => a.interval_minutes - b.interval_minutes,
      render: (_, record) => `${record.interval_minutes} min`,
    },
    {
      title: 'Enabled',
      key: 'enabled',
      width: '2em',
      minWidth: '2em',
      className: 'text-center',
      plainRender: true,
      sorter: (a, b) => Number(a.enabled ?? false) - Number(b.enabled ?? false),
      render: (_, record) => (
        <span onClick={(event) => event.stopPropagation()}>
          <Switch
            size="small"
            checked={!!record.enabled}
            disabled={readonly || togglingId === record.otel_destination_id}
            loading={togglingId === record.otel_destination_id}
            onChange={(checked) => handleToggleEnabled(record, checked)}
          />
        </span>
      ),
    },
    {
      title: 'Test',
      key: 'test',
      plainRender: true,
      render: (_, record) => (
        <Button
          disabled={readonly}
          type="text"
          className="hover-info text-center w-100"
          icon={<PlayCircleOutlined />}
          title="Test connection"
          onClick={(event) => {
            event.stopPropagation();
            setTesting(record);
            setTestTimestamp(Date.now());
          }}
        />
      ),
    },
    {
      title: 'Actions',
      key: 'actions',
      plainRender: true,
      render: (_, record) => (
        <span
          style={{ display: 'flex', gap: '0.25em' }}
          onClick={(event) => event.stopPropagation()}
        >
          <Button
            type="text"
            size="small"
            title="Edit destination"
            icon={<EditOutlined />}
            onClick={() => {
              setEditing(record);
              setIsModalOpen(true);
            }}
          />
          <Popconfirm
            title="Delete this destination?"
            description="Export stops immediately and the delivery cursor is discarded."
            okText="Delete"
            okButtonProps={{ danger: true }}
            disabled={readonly}
            onConfirm={() => handleDelete(record)}
          >
            <Button type="text" size="small" danger icon={<DeleteOutlined />} disabled={readonly} />
          </Popconfirm>
        </span>
      ),
    },
  ];

  if (!isPremium) {
    return (
      <Text style={{ fontSize: 14 }}>
        It is not available in the Free Edition, check here{' '}
        <a href="https://xormon.com/OpenTelemetry-monitoring.php" target="_blank" rel="noopener noreferrer">
          OpenTelemetry docu
        </a>
      </Text>
    );
  }

  if (isLoading) {
    return <XmSpinner />;
  }

  return (
    <div className="xm-otel">
      <Flex align="center" justify="space-between">
        <XmButton
          style={{ display: 'block', margin: '.5em 0' }}
          icon={<PlusOutlined />}
          disabled={readonly}
          onClick={() => {
            setEditing(undefined);
            setIsModalOpen(true);
          }}
        >
          Add destination
        </XmButton>
        <XmHelp href="https://xormon.com/OpenTelemetry-monitoring.php" />
      </Flex>

      <tscope.XmTable
        dataSource={destinations}
        columns={columns}
        rowKey={(record) => record.otel_destination_id}
        pagination={false}
      />

      <OtelConnectionTestModal
        timestamp={testTimestamp}
        label={testing?.label}
        destination={{ otel_destination_id: testing?.otel_destination_id }}
      />

      <OtelDestinationModal
        open={isModalOpen}
        destination={editing}
        platforms={platforms}
        isLoadingPlatforms={isLoadingPlatforms}
        classes={classes}
        isLoadingClasses={isLoadingClasses}
        architecture={architecture}
        licensed={licensed}
        isLoadingLicensed={isLoadingLicensed}
        onSaved={handleSave}
        onClose={() => {
          setIsModalOpen(false);
          setEditing(undefined);
        }}
      />
    </div>
  );
}
