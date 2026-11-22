import { OTEL_GRANULARITY, OTEL_SUBSYSTEM_FIRST_CLASSES } from '@const/otel.constants';
import { IMetric, ItemGroupMetricRequest, Property } from '@dto/architecture.dto';
import { OtelGranularity, OtelVolumeEstimate } from '@dto/otel.dto';
import { Alert, ConfigProvider, Form, Space, Switch } from 'antd';
import { FC, useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { XmSelect } from 'src/component/select/XmSelect';
import { defaultRule, formatRuleDataForApi, validRule } from 'src/component/selectItems/XmRule';
import XmRuleList, { RuleGroup } from 'src/component/selectItems/XmRuleList';
import { RoutePath } from 'src/data/Routes';
import useDebounce from 'src/hook/useDebounce';
import { Log } from 'src/service/log.service';
import { estimateOtelVolume, getOtelGranularities, getOtelMetrics, getOtelProperties } from '../helpers/OtelAPI';
import { ClassOption, HwTypeOption, OtelSelectionFormValues, SubsystemOption } from '../interface/iOtel';
import { OtelArchitecture } from '../hook/useOtelArchitecture';
import useOtelScopeOptions, { licenseTechnology } from '../hook/useOtelScopeOptions';

const GRANULARITY_OPTIONS = Object.keys(OTEL_GRANULARITY).map((key) => ({ label: key, value: key }));

interface Props {
  name: number;
  classes: ClassOption[];
  isLoadingClasses: boolean;
  architecture: OtelArchitecture;
  licensed: string[];
  isLoadingLicensed: boolean;
}

const OtelSelectionForm: FC<Props> = ({
  name,
  classes,
  isLoadingClasses,
  architecture,
  licensed,
  isLoadingLicensed,
}) => {
  // XmRule resets form data on change
  'use no memo';
  const form = Form.useFormInstance();
  const path = (field: string) => ['selections', name, field];

  const cls = Form.useWatch(path('class'), form) as string;
  const hwType = Form.useWatch(path('hw_type'), form) as string;
  const subsystem = Form.useWatch(path('subsystem'), form) as string;
  const metrics = Form.useWatch(path('metrics'), form) as string[];
  const granularity = Form.useWatch(path('granularity'), form) as string;

  const { hwTypes, subsystems } = useOtelScopeOptions(architecture.rows, cls, hwType);

  const hasLicense = useCallback(
    (technology?: string) => isLoadingLicensed || !technology || licensed.includes(technology),
    [isLoadingLicensed, licensed]
  );
  // a hw_type-licensed class is usable when at least one of its hw_types is licensed
  const hasClassLicense = useCallback(
    (option: string) =>
      OTEL_SUBSYSTEM_FIRST_CLASSES.includes(option)
        ? hasLicense(option)
        : architecture.isLoading ||
          architecture.rows.some((row) => row.class === option && !!row.hw_type && hasLicense(row.hw_type)),
    [architecture.isLoading, architecture.rows, hasLicense]
  );
  const technology = licenseTechnology(cls, hwType);
  const scopeLicensed = technology ? hasLicense(technology) : !cls || hasClassLicense(cls);
  const classLabel = classes.find((option) => option.class === cls)?.label ?? cls;
  const unlicensedTitle = hwType
    ? `No valid license for '${architecture.hwTypeLabel(hwType)}'`
    : technology
      ? `No valid license for '${classLabel}'`
      : `No valid license for any HW type of '${classLabel}'`;

  const [metricOptions, setMetricOptions] = useState<IMetric[]>([]);
  const [propertyOptions, setPropertyOptions] = useState<Property[]>([]);
  const [allowedGranularities, setAllowedGranularities] = useState<OtelGranularity[]>([]);
  const [isLoadingGranularities, setIsLoadingGranularities] = useState(false);
  const [isLoadingKeys, setIsLoadingKeys] = useState(false);
  const [estimate, setEstimate] = useState<OtelVolumeEstimate>(undefined);
  // debounced: regex fields change on every keystroke
  const groups = useDebounce(Form.useWatch(path('groups'), form) as RuleGroup[]);

  const buildRequest = useCallback((): ItemGroupMetricRequest => {
    const selection = form.getFieldValue(['selections', name]) as OtelSelectionFormValues;
    const valid = (selection?.groups ?? []).filter(validRule);
    if (!selection?.class || !selection.subsystem || !valid.length) {
      return undefined;
    }

    return {
      class: selection.class,
      hw_type: selection.hw_type,
      subsystem: selection.subsystem,
      ...formatRuleDataForApi(valid[0]),
    };
  }, [form, name]);

  useEffect(() => {
    if (!cls || !subsystem) {
      setAllowedGranularities([]);
      return;
    }

    let cancelled = false;
    setIsLoadingGranularities(true);
    getOtelGranularities(cls, subsystem, hwType)
      .then((granularities) => {
        if (cancelled) return;
        setAllowedGranularities(granularities);

        const current = form.getFieldValue(path('granularity')) as OtelGranularity;
        if (granularities.length && !granularities.includes(current)) {
          form.setFields([{ name: path('granularity'), value: granularities[0] }]);
        }
      })
      .catch((error) => Log.error('Failed to load available granularities', error))
      .finally(() => {
        if (!cancelled) setIsLoadingGranularities(false);
      });

    return () => {
      cancelled = true;
    };
  }, [cls, hwType, subsystem]);

  // from the selected items, not class+subsystem: storage and san carry no hw_type
  useEffect(() => {
    const request = buildRequest();
    if (!request) {
      setMetricOptions([]);
      setPropertyOptions([]);
      return;
    }

    let cancelled = false;
    setIsLoadingKeys(true);
    Promise.all([getOtelMetrics(request), getOtelProperties(request)])
      .then(([metrics, properties]) => {
        if (cancelled) return;
        setMetricOptions(metrics);
        setPropertyOptions(properties);
      })
      .catch((error) => Log.error('Failed to load metrics and configuration keys', error))
      .finally(() => {
        if (!cancelled) setIsLoadingKeys(false);
      });

    return () => {
      cancelled = true;
    };
  }, [buildRequest, cls, hwType, subsystem, groups]);

  const refreshEstimate = useCallback(() => {
    const selection = form.getFieldValue(['selections', name]) as OtelSelectionFormValues;
    const valid = (selection?.groups ?? []).filter(validRule);
    if (!selection?.class || !selection.subsystem || !selection.metrics?.length || !valid.length) {
      setEstimate(undefined);
      return;
    }

    estimateOtelVolume({
      class: selection.class,
      hw_type: selection.hw_type,
      subsystem: selection.subsystem,
      granularity: selection.granularity,
      metrics: selection.metrics,
      configuration: selection.configuration,
      groups: valid.map(formatRuleDataForApi),
    })
      .then(setEstimate)
      .catch(() => setEstimate(undefined));
  }, [form, name]);

  useEffect(refreshEstimate, [refreshEstimate, metrics, granularity, subsystem, cls, hwType, groups]);

  const resetScope = (keepClass = false) => {
    form.setFields([
      ...(keepClass ? [] : [{ name: path('hw_type'), value: undefined }]),
      { name: path('subsystem'), value: undefined },
      { name: path('metrics'), value: [] },
      { name: path('configuration'), value: [] },
      { name: path('groups'), value: [{ ...defaultRule }] },
    ]);
    setEstimate(undefined);
  };

  const isRuleVisible = !!cls && !!subsystem;

  return (
    // componentDisabled locks every antd control in the subtree; an unlicensed
    // selection is resolved by renewing the license, not by editing it
    <ConfigProvider componentDisabled={!scopeLicensed}>
      <div className="xm-otel-selection">
        {!scopeLicensed && (
          <Alert
            type="error"
            showIcon
            style={{ marginBottom: 12 }}
            title={unlicensedTitle}
            description={
              <>
                This selection is not exported and cannot be edited until the license for this technology is renewed.
                Select from licensed technologies, check in{' '}
                <Link to={RoutePath.SETTINGS + RoutePath.HELP + RoutePath.LICENSE}>Settings → Help → License</Link>.
              </>
            }
          />
        )}
        <Space size="middle" wrap align="start">
          <Form.Item
            label="Device class"
            name={[name, 'class']}
            rules={[{ required: true, message: 'Please select a class' }]}
          >
            <XmSelect
              placeholder="Select class"
              style={{ minWidth: 180 }}
              loading={isLoadingClasses}
              options={classes.map((option) => ({
                label: option.label,
                value: option.class,
                disabled: !hasClassLicense(option.class),
              }))}
              onChange={() => resetScope()}
            />
          </Form.Item>

          <Form.Item
            label="HW type"
            name={[name, 'hw_type']}
            rules={[{ required: !!hwTypes.length, message: 'Please select a HW type' }]}
          >
            <XmSelect
              placeholder="Select HW type"
              style={{ minWidth: 180 }}
              allowClear
              disabled={!cls || !hwTypes.length}
              loading={architecture.isLoading}
              options={hwTypes.map((option: HwTypeOption) => ({
                label: option.label,
                value: option.hw_type,
                disabled: !hasLicense(option.hw_type),
              }))}
              onChange={() => resetScope(true)}
            />
          </Form.Item>

          <Form.Item
            label="Subsystem"
            name={[name, 'subsystem']}
            rules={[{ required: true, message: 'Please select a subsystem' }]}
          >
            <XmSelect
              placeholder="Select subsystem"
              style={{ minWidth: 180 }}
              disabled={!cls}
              loading={architecture.isLoading}
              options={subsystems.map((option: SubsystemOption) => ({
                label: option.label,
                value: option.subsystem,
              }))}
              onChange={() => {
                form.setFields([
                  { name: path('metrics'), value: [] },
                  { name: path('configuration'), value: [] },
                  { name: path('groups'), value: [{ ...defaultRule }] },
                ]);
              }}
            />
          </Form.Item>

          <Form.Item
            label="Granularity"
            name={[name, 'granularity']}
            tooltip="Which aggregate table to read. Coarser granularity means far fewer data points. Only aggregates that exist for this subsystem are offered."
            rules={[{ required: true, message: 'Please select a granularity' }]}
          >
            <XmSelect
              style={{ minWidth: 110 }}
              disabled={!subsystem}
              loading={isLoadingGranularities}
              options={GRANULARITY_OPTIONS.filter(
                (option) => !allowedGranularities.length || allowedGranularities.includes(option.value as OtelGranularity)
              )}
            />
          </Form.Item>

          <Form.Item label="Enabled" name={[name, 'enabled']} valuePropName="checked">
            <Switch />
          </Form.Item>
        </Space>

        {isRuleVisible && (
          <>
            <XmRuleList
              cls={cls}
              hw_type={hwType}
              subsystem={subsystem}
              // mountPoint is RELATIVE (antd prefixes it inside Form.List); dependenciesPoint is absolute
              mountPoint={[name, 'groups'] as never}
              dependenciesPoint={['selections', name, 'groups']}
            />
            <Form.Item
              name={[name, 'rulesValid']}
              rules={[
                {
                  validator: () => {
                    const groups = form.getFieldValue(['selections', name, 'groups']) as RuleGroup[];
                    return groups?.some(validRule)
                      ? Promise.resolve()
                      : Promise.reject(new Error('Add at least one rule with items, a valid regex, or tags'));
                  },
                },
              ]}
            >
              <span />
            </Form.Item>
          </>
        )}

        <Form.Item
          label="Metrics"
          name={[name, 'metrics']}
          tooltip="Explicit list - there is no wildcard, because every metric adds to the volume you are billed for."
          rules={[
            {
              validator: (_, value: string[]) => {
                const configuration = form.getFieldValue(path('configuration')) as string[];
                return value?.length || configuration?.length
                  ? Promise.resolve()
                  : Promise.reject(new Error('Select at least one metric or configuration key'));
              },
            },
          ]}
        >
          <XmSelect
            mode="multiple"
            placeholder={metricOptions.length ? 'Select metrics' : 'Define an item rule first'}
            disabled={!metricOptions.length}
            loading={isLoadingKeys}
            options={metricOptions.map((metric) => ({
              label: metric.unit
                ? `${metric.longLabel ?? metric.label} (${metric.unit})`
                : metric.longLabel ?? metric.label,
              value: metric.metric,
            }))}
            onChange={refreshEstimate}
          />
        </Form.Item>

        <Form.Item
          label="Configuration"
          name={[name, 'configuration']}
          tooltip="Configuration keys are sent as resource attributes on the item, not as metrics."
        >
          <XmSelect
            mode="multiple"
            placeholder={propertyOptions.length ? 'Select configuration keys' : 'Define an item rule first'}
            disabled={!propertyOptions.length}
            loading={isLoadingKeys}
            options={propertyOptions.map((entry) => ({ label: entry.label, value: entry.property_name }))}
          />
        </Form.Item>

        {estimate && (
          <Alert
            type={estimate.dataPointsPerMinute > 100000 ? 'warning' : 'info'}
            showIcon
            style={{ marginTop: 12 }}
            title={
              `${estimate.items.toLocaleString()} items x ${estimate.metrics} metrics at ${estimate.granularity}` +
              ` = ${estimate.dataPointsPerMinute.toLocaleString()} data points/min` +
              ` (${estimate.dataPointsPerDay.toLocaleString()}/day)`
            }
            description={
              estimate.dataPointsPerMinute > 100000
                ? 'That is a high volume. Consider a coarser granularity or fewer metrics.'
                : undefined
            }
          />
        )}
      </div>
    </ConfigProvider>
  );
};

export default OtelSelectionForm;
