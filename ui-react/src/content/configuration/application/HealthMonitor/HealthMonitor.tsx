import { ReloadOutlined } from "@ant-design/icons";
import { STATUS } from "@const/healthStatus.constants";
import {
  HealthMailGroupsResponseDTO,
  HealthMonitorEmail,
  HealthStatusResponse,
  MailGroupsPayload,
  ServiceStatus
} from "@dto/healthMonitor.dto";
import { MailGroup } from "@dto/mailGroup.dto";
import { SettingKey, SettingsItem } from "@dto/settings.dto";
import { hsDot } from "@parts/table/BoxTable";
import { Button, Card, Checkbox, Form, InputNumber, Select, Space, Typography } from "antd";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getEmails } from "src/component/emailGroups/emailGroupService";
import { XmHelp } from "src/component/help/XmHelp";
import { XmTableScope } from "src/component/table/XmTable";
import { API_URL } from "src/data/Api";
import { Log } from "src/service/log.service";
import { deleteApi, getApi, postApi } from "src/util/apiCalls";
import { TextUtil } from "src/util/TextUtil";
import { getSettings, saveSettings } from "../../../../service/settings.service";
import "./HealthMonitor.less";

interface HealthStatusTableRow {
  key: string;
  service: string;
  status: ServiceStatus;
  note: string;
}

const { Text } = Typography;

const keysHealthMonitor = SettingKey.HEALTHMONITOR;

interface HealthMonitorSettingsTyped {
  HEALTHMONITOR_ADMIN_GROUP: boolean;
  HEALTHMONITOR_EMAIL_GROUPS: boolean;
  HEALTHMONITOR_FS_THRESHOLD: number;
  HEALTHMONITOR_CPU_THRESHOLD: number;
  HEALTHMONITOR_MEM_THRESHOLD: number;
  HEALTHMONITOR_PAGING_THRESHOLD: number;
}

const HealthServiceStatus = {
  UP: "up",
  DOWN: "down",
} as const;

const HEALTH_CONSTANTS = {
  NORMAL_SERVICE_MESSAGE: "Service is running normally",
  ERROR_SERVICE_MESSAGE: "Service is not responding",
  TIME_UPDATE_INTERVAL: 30000, // 30 seconds - update interval for "Last checked"
} as const;

// Helper to convert typed settings back to string format for API
const settingsToApi = (settings: HealthMonitorSettingsTyped): SettingsItem => {
  return Object.entries(settings).reduce((acc, [key, value]) => {
    acc[key] = String(value);
    return acc;
  }, {} as SettingsItem);
};

// Get priority for sorting health status (CRITICAL -> UNKNOWN -> OK)
const getStatusPriority = (row: HealthStatusTableRow): number => {
  if (row.status === HealthServiceStatus.DOWN) return 0;
  if (row.key === "proxy" && row.status === HealthServiceStatus.UP && row.note !== HEALTH_CONSTANTS.NORMAL_SERVICE_MESSAGE) return 1;
  return 2;
};

const HealthMonitor = () => {
  const [tscope] = useState(() => new XmTableScope<HealthStatusTableRow>());
  const [form] = Form.useForm();
  const aborterRef = useRef<AbortController>(undefined);

  // Health Status State
  const [healthStatusTable, setHealthStatusTable] = useState<HealthStatusTableRow[]>([]);
  const [isLoadingHealth, setIsLoadingHealth] = useState(false);
  const [lastChecked, setLastChecked] = useState<Date | null>(null);
  const [currentTime, setCurrentTime] = useState(new Date());

  // Mail Groups State
  const [activeMailGroups, setActiveMailGroups] = useState<HealthMonitorEmail[]>([]);
  const [allMailGroups, setAllMailGroups] = useState<MailGroup[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [isLoadingData, setIsLoadingData] = useState(false);

  // Settings State
  const [settings, setSettings] = useState<HealthMonitorSettingsTyped>({
    HEALTHMONITOR_ADMIN_GROUP: false,
    HEALTHMONITOR_EMAIL_GROUPS: false,
    HEALTHMONITOR_FS_THRESHOLD: 0,
    HEALTHMONITOR_MEM_THRESHOLD: 0,
    HEALTHMONITOR_CPU_THRESHOLD: 0,
    HEALTHMONITOR_PAGING_THRESHOLD: 0,
  });

  // Local state for form (modified by user, not yet saved)
  const [localMailGroupIds, setLocalMailGroupIds] = useState<number[]>([]);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  // Fetch Settings
  const fetchSettings = useCallback(async () => {
    setIsLoadingData(true);
    aborterRef.current?.abort();
    aborterRef.current = new AbortController();

    try {
      const response = await getSettings(keysHealthMonitor.PREFIX);
      const fetchedSettings = response.data.data;

      keysHealthMonitor.reType(fetchedSettings);
      setSettings(fetchedSettings as unknown as HealthMonitorSettingsTyped);
    } catch (error) {
      if (!(error instanceof DOMException)) {
        Log.error("Failed to fetch settings", error);
      }
    } finally {
      setIsLoadingData(false);
    }
  }, []);

  // Fetch Health Status
  const fetchHealthStatus = useCallback(async () => {
    setIsLoadingHealth(true);
    const controller = new AbortController();

    try {
      const response = await getApi<HealthStatusResponse>("/health", controller.signal);

      const healthData = response.data;
      const tableData = Object.entries(healthData.details || {}).map(([service, data]) => ({
        key: service,
        service: service.charAt(0).toUpperCase() + service.slice(1),
        status: data.status,
        note: data.message || (data.status === HealthServiceStatus.UP ? HEALTH_CONSTANTS.NORMAL_SERVICE_MESSAGE : HEALTH_CONSTANTS.ERROR_SERVICE_MESSAGE),
      }));

      // Sort by priority: CRITICAL -> UNKNOWN -> OK
      tableData.sort((a, b) => getStatusPriority(a) - getStatusPriority(b));

      setHealthStatusTable(tableData);
      setLastChecked(new Date());
    } catch (error) {
      if (!(error instanceof DOMException)) {
        Log.error("Failed to fetch health status", error);
      }
    } finally {
      setIsLoadingHealth(false);
    }
  }, []);

  // Fetch Active Mail Groups
  const fetchActiveMailGroups = useCallback(async () => {
    setIsLoadingData(true);
    const controller = new AbortController();

    try {
      const response = await getApi<HealthMailGroupsResponseDTO>(API_URL.HEALTH, controller.signal);
      setActiveMailGroups(response.data.data || []);
    } catch (error) {
      if (!(error instanceof DOMException)) {
        Log.error("Failed to fetch active mail groups", error);
      }
    } finally {
      setIsLoadingData(false);
    }
  }, []);

  // Fetch All Mail Groups
  const fetchAllMailGroups = useCallback(async () => {
    try {
      const response = await getEmails();
      setAllMailGroups(response.data.data || []);
    } catch (error) {
      if (!(error instanceof DOMException)) {
        Log.error("Failed to fetch all mail groups", error);
      }
    }
  }, []);

  // Update current time periodically to refresh "Last checked" display
  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentTime(new Date());
    }, HEALTH_CONSTANTS.TIME_UPDATE_INTERVAL);

    return () => clearInterval(interval);
  }, []);

  // Initial data fetch
  useEffect(() => {
    void fetchHealthStatus();
    void fetchActiveMailGroups();
    void fetchAllMailGroups();
    void fetchSettings();

    return () => {
      aborterRef.current?.abort();
    };
  }, [fetchHealthStatus, fetchActiveMailGroups, fetchAllMailGroups, fetchSettings]);

  // Sync local state with server state when activeMailGroups changes
  useEffect(() => {
    const serverMailGroupIds = activeMailGroups.map(g => g.mail_group_id);
    setLocalMailGroupIds(serverMailGroupIds);
  }, [activeMailGroups]);

  // Handle Mail Group Selection Change (local only, not saved to backend)
  const handleMailGroupsChange = useCallback((selectedIds: number[]) => {
    setLocalMailGroupIds(selectedIds);
    setHasUnsavedChanges(true);
  }, []);

  // Handle Settings Change
  const handleSettingsChange = useCallback((field: keyof HealthMonitorSettingsTyped, value: boolean | number | null) => {
    if (value === null) return;
    setSettings(prev => ({ ...prev, [field]: value }));
    setHasUnsavedChanges(true);
  }, []);

  // Filter option for mail groups select - memoized
  const filterMailGroupOption = useCallback(
    (input: string, option?: { value: number; label: string; }) => {
      const group = allMailGroups.find(g => g.mail_group_id === option?.value);
      return group ? group.label.toLowerCase().includes(input.toLowerCase()) : false;
    },
    [allMailGroups]
  );

  // Handle Cancel - reset to server state
  const handleCancelChanges = useCallback(() => {
    // Reset mail groups to server state
    const serverMailGroupIds = activeMailGroups.map(g => g.mail_group_id);
    setLocalMailGroupIds(serverMailGroupIds);

    void fetchSettings();

    setHasUnsavedChanges(false);
  }, [activeMailGroups, fetchSettings]);

  // Handle Save Configuration
  const handleSaveConfiguration = useCallback(async () => {
    setIsLoadingData(true);
    setIsSaving(true);
    try {
      // Save settings (checkboxes, thresholds) - convert to API format
      await saveSettings(settingsToApi(settings));

      // Save mail groups
      const currentIds = activeMailGroups.map(g => g.mail_group_id);
      const addedIds = localMailGroupIds.filter(id => !currentIds.includes(id));
      const removedIds = currentIds.filter(id => !localMailGroupIds.includes(id));

      // Add new groups
      if (addedIds.length > 0) {
        const payload: MailGroupsPayload = { mail_groups: addedIds };
        await postApi<HealthMailGroupsResponseDTO, MailGroupsPayload>(API_URL.HEALTH, payload);
      }

      // Remove groups in batch (optimized)
      if (removedIds.length > 0) {
        const payload: MailGroupsPayload = { mail_groups: removedIds };
        await deleteApi(API_URL.HEALTH, { data: payload });
      }

      // Refresh mail groups from server
      await fetchActiveMailGroups();

      Log.info("Alert Configuration saved");
      setHasUnsavedChanges(false);
    } catch (error) {
      Log.error("Failed to save configuration", error);
    } finally {
      setIsLoadingData(false);
      setIsSaving(false);
    }
  }, [settings, activeMailGroups, localMailGroupIds, fetchActiveMailGroups]);

  // Format last checked time
  const lastCheckedText = useMemo(() => {
    if (!lastChecked) return "Never";

    const diffMs = currentTime.getTime() - lastChecked.getTime();
    const diffMins = Math.floor(diffMs / 60000);

    if (diffMins < 1) return "Just now";
    if (diffMins === 1) return "1 minute ago";
    if (diffMins < 60) return `${diffMins} minutes ago`;

    const diffHours = Math.floor(diffMins / 60);
    if (diffHours === 1) return "1 hour ago";
    return `${diffHours} hours ago`;
  }, [lastChecked, currentTime]);

  // Available mail groups for select - memoized
  const availableMailGroups = useMemo(
    () =>
      allMailGroups.map(group => ({
        label: group.label,
        value: group.mail_group_id,
      })),
    [allMailGroups]
  );

  // Count healthy/unhealthy services - memoized
  const healthySummary = useMemo(
    () => ({
      total: healthStatusTable.length,
      healthy: healthStatusTable.filter(s => s.status === HealthServiceStatus.UP).length,
      unhealthy: healthStatusTable.filter(s => s.status === HealthServiceStatus.DOWN).length,
    }),
    [healthStatusTable]
  );

  return (
    <div className="xm-health-monitor">
      {/* Health Status Section */}
      <Card
        title={
          <Space>
            <span>Health Status</span>
            {healthySummary.total > 0 && (
              <Text type={healthySummary.unhealthy > 0 ? "danger" : "success"}>
                ({healthySummary.healthy}/{healthySummary.total} healthy)
              </Text>
            )}
          </Space>
        }
        extra={
          <Space>
            <Text type="secondary" className="xm-health-monitor__last-checked">
              Last checked: {lastCheckedText}
            </Text>
            <Button icon={<ReloadOutlined />} onClick={fetchHealthStatus} loading={isLoadingHealth} size="small">
              Refresh
            </Button>
          </Space>
        }
        className="xm-health-monitor__card"
      >
        <tscope.XmTable
          stretch
          dataSource={healthStatusTable}
          rowKey="key"
          loading={isLoadingHealth}
          pagination={false}
        >
          <tscope.Col key="service" dataIndex="service" title="Service" width="auto" />
          <tscope.Col
            key="status"
            dataIndex="status"
            title="Status"
            width={50}
            align="center"
            render={(status: ServiceStatus, record: HealthStatusTableRow) => {
              if (status === HealthServiceStatus.UP && record.note !== HEALTH_CONSTANTS.NORMAL_SERVICE_MESSAGE) {
                return hsDot(STATUS.UNKNOWN);
              }
              return hsDot(status === HealthServiceStatus.UP ? STATUS.OK : STATUS.CRITICAL);
            }}
          />
          <tscope.Col key="note" dataIndex="note" title="Note" width={160} render={(note: string) => <Text>{TextUtil.trimMiddle(note, 38)}</Text>} />
        </tscope.XmTable>
      </Card>

      {/* Alert Configuration Section */}
      <Card title="Alert Configuration" className="xm-health-monitor__card">
        <Form form={form} layout="vertical">
          <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
            <Checkbox
              checked={settings.HEALTHMONITOR_ADMIN_GROUP}
              onChange={e => handleSettingsChange("HEALTHMONITOR_ADMIN_GROUP", e.target.checked)}
              disabled={isLoadingData}
            >
              All Admin users <XmHelp size={12} tooltip="Alert message will be sent to the email addresses of all users in the admin group." />
            </Checkbox>

            <div>
              <Checkbox
                checked={settings.HEALTHMONITOR_EMAIL_GROUPS}
                onChange={e => handleSettingsChange("HEALTHMONITOR_EMAIL_GROUPS", e.target.checked)}
                disabled={isLoadingData}
              >
                Selected Email Groups
              </Checkbox>

              <div className="xm-health-monitor__select">
                <Select
                  mode="multiple"
                  className="xm-health-monitor__select-input"
                  placeholder="Select email groups to receive alerts"
                  value={localMailGroupIds}
                  onChange={handleMailGroupsChange}
                  options={availableMailGroups}
                  disabled={!settings.HEALTHMONITOR_EMAIL_GROUPS || isLoadingData}
                  loading={isLoadingData}
                  showSearch={{ filterOption: filterMailGroupOption }}
                />
                {localMailGroupIds.length > 0 && (
                  <Text type="secondary" className="xm-health-monitor__select-info">
                    {localMailGroupIds.length} email group(s) selected
                  </Text>
                )}
              </div>
            </div>

            <Form.Item
              label="Filesystem Usage"
              tooltip="Alert will be sent when filesystem usage exceeds this threshold"
              className="xm-health-monitor__form-item-no-margin"
            >
              <Space>
                <InputNumber
                  min={0}
                  max={100}
                  value={settings.HEALTHMONITOR_FS_THRESHOLD}
                  onChange={value => handleSettingsChange("HEALTHMONITOR_FS_THRESHOLD", value)}
                  className="xm-health-monitor__input-number"
                  disabled={isLoadingData}
                />
                <Text>%</Text>
              </Space>
            </Form.Item>

            <Form.Item
              label="CPU Usage"
              tooltip="Alert will be sent when cpu usage exceeds this threshold"
              className="xm-health-monitor__form-item-no-margin"
            >
              <Space>
                <InputNumber
                  min={0}
                  max={100}
                  value={settings.HEALTHMONITOR_CPU_THRESHOLD}
                  onChange={value => handleSettingsChange("HEALTHMONITOR_CPU_THRESHOLD", value)}
                  className="xm-health-monitor__input-number"
                  disabled={isLoadingData}
                />
                <Text>%</Text>
              </Space>
            </Form.Item>

            <Form.Item
              label="Memory Usage"
              tooltip="Alert will be sent when memory usage exceeds this threshold"
              className="xm-health-monitor__form-item-no-margin"
            >
              <Space>
                <InputNumber
                  min={0}
                  max={100}
                  value={settings.HEALTHMONITOR_MEM_THRESHOLD}
                  onChange={value => handleSettingsChange("HEALTHMONITOR_MEM_THRESHOLD", value)}
                  className="xm-health-monitor__input-number"
                  disabled={isLoadingData}
                />
                <Text>%</Text>
              </Space>
            </Form.Item>

            <Form.Item
              label="Paging Usage"
              tooltip="Alert will be sent when paging usage exceeds this threshold"
              className="xm-health-monitor__form-item-no-margin"
            >
              <Space>
                <InputNumber
                  min={0}
                  max={100}
                  value={settings.HEALTHMONITOR_PAGING_THRESHOLD}
                  onChange={value => handleSettingsChange("HEALTHMONITOR_PAGING_THRESHOLD", value)}
                  className="xm-health-monitor__input-number"
                  disabled={isLoadingData}
                />
                <Text>%</Text>
              </Space>
            </Form.Item>
          </Space>

          <div className="xm-health-monitor__actions">
            <Space>
              {hasUnsavedChanges && (
                <Text type="warning" className="xm-health-monitor__unsaved-warning">
                  You have unsaved changes
                </Text>
              )}
              <Button onClick={handleCancelChanges} disabled={!hasUnsavedChanges || isLoadingData}>
                Cancel
              </Button>
              <Button type="primary" onClick={handleSaveConfiguration} loading={isSaving} disabled={!hasUnsavedChanges}>
                Save Configuration
              </Button>
            </Space>
          </div>
        </Form>
      </Card>
    </div>
  );
};

export default HealthMonitor;
