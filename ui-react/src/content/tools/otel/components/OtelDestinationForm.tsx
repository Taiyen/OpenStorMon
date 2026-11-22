import { DeleteOutlined } from '@ant-design/icons';
import { OTEL_GRANULARITY } from '@const/otel.constants';
import { OtelPlatformPreset } from '@dto/otel.dto';
import { Alert, Button, Collapse, Form, FormInstance, Input, Space, Switch, Tag } from 'antd';
import { FC, useState } from 'react';
import { XmButton } from 'src/component/button/XmButton';
import { XmSelect } from 'src/component/select/XmSelect';
import { defaultRule } from 'src/component/selectItems/XmRule';
import { OtelArchitecture } from '../hook/useOtelArchitecture';
import { licenseTechnology } from '../hook/useOtelScopeOptions';
import { ClassOption, OtelDestinationFormValues, OtelSelectionFormValues } from '../interface/iOtel';
import OtelSelectionForm from './OtelSelectionForm';

const INTERVAL_OPTIONS = Array.from({ length: 12 }, (_, i) => (i + 1) * 5)
  .map((minutes) => ({ label: `${minutes} min`, value: minutes }));

// preset.supported is false for anything never sent a real payload
const ExperimentalTag = () => (
  <Tag color="purple" style={{ marginInlineEnd: 0 }}>experimental</Tag>
);

interface Props {
  form: FormInstance<OtelDestinationFormValues>;
  platforms: OtelPlatformPreset[];
  isLoadingPlatforms: boolean;
  classes: ClassOption[];
  isLoadingClasses: boolean;
  architecture: OtelArchitecture;
  licensed: string[];
  isLoadingLicensed: boolean;
  hasToken: boolean;
}

const OtelDestinationForm: FC<Props> = ({
  form,
  platforms,
  isLoadingPlatforms,
  classes,
  isLoadingClasses,
  architecture,
  licensed,
  isLoadingLicensed,
  hasToken,
}) => {
  'use no memo';
  const [activeSelection, setActiveSelection] = useState<number>(0);

  const platform = Form.useWatch('platform', form);
  const preset = platforms.find((entry) => entry.platform === platform);

  const newSelection = (): OtelSelectionFormValues => ({
    class: undefined,
    hw_type: undefined,
    subsystem: undefined,
    granularity: OTEL_GRANULARITY['5m'],
    metrics: [],
    configuration: [],
    enabled: true,
    groups: [{ ...defaultRule }],
  });

  return (
    <>
      <Space size="middle" wrap align="start">
        <Form.Item label="Label" name="label" rules={[{ required: true, message: 'Please enter a label' }]}>
          <Input placeholder="e.g. Grafana production" style={{ minWidth: 220 }} />
        </Form.Item>

        <Form.Item
          label="Platform"
          name="platform"
          tooltip="Everything is sent as OTLP. The platform only fills in the endpoint shape, auth header and the few per-vendor quirks."
          rules={[{ required: true, message: 'Please select a platform' }]}
        >
          <XmSelect
            style={{ minWidth: 220 }}
            loading={isLoadingPlatforms}
            // label stays a plain string so the select's search keeps matching on it
            options={platforms.map((entry) => ({
              label: entry.label,
              value: entry.platform,
              supported: entry.supported,
            }))}
            optionRender={(option) => (
              <Space size={4}>
                {option.label}
                {!option.data.supported && <ExperimentalTag />}
              </Space>
            )}
            labelRender={(option) => {
              const entry = platforms.find((item) => item.platform === option.value);
              return (
                <Space size={4}>
                  {entry?.label ?? option.label}
                  {entry && !entry.supported && <ExperimentalTag />}
                </Space>
              );
            }}
          />
        </Form.Item>

        <Form.Item
          label="Push interval"
          name="interval_minutes"
          tooltip="How often the exporter reads new rows and pushes them. Passes are aligned to the clock, so a 5 minute interval fires at :00, :05, :10 and so on regardless of when the service started."
          rules={[{ required: true }]}
        >
          <XmSelect style={{ minWidth: 130 }} options={INTERVAL_OPTIONS} />
        </Form.Item>

        <Form.Item label="Enabled" name="enabled" valuePropName="checked">
          <Switch />
        </Form.Item>
      </Space>

      <Form.Item
        label="Endpoint"
        name="endpoint"
        tooltip={
          preset
            ? `OTLP endpoint. Leave off the path and ${preset.quirks.defaultPath} is appended automatically.`
            : 'OTLP/HTTP endpoint'
        }
        rules={[
          { required: true, message: 'Please enter an endpoint' },
          {
            validator: (_, value: string) => {
              if (!value) return Promise.resolve();
              let parsed: URL;
              try {
                parsed = new URL(value);
              } catch {
                return Promise.reject(new Error('Endpoint must be a valid URL, e.g. http://collector:4318'));
              }
              if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname) {
                return Promise.reject(new Error('Endpoint must start with http:// or https://'));
              }
              return Promise.resolve();
            },
          },
        ]}
      >
        <Input placeholder={preset?.endpointHint ?? 'https://collector.internal:4318'} />
      </Form.Item>

      <Form.Item
        label="API token"
        name="api_token"
        tooltip={
          preset
            ? `Sent as ${preset.quirks.authHeader}${preset.quirks.authPrefix ? `: ${preset.quirks.authPrefix}...` : ''}`
            : undefined
        }
        extra={hasToken ? 'A token is stored. Leave blank to keep it, or enter a new one to replace it.' : undefined}
      >
        <Input.Password
          placeholder={hasToken ? '********' : 'Token or API key'}
          autoComplete="new-password"
        />
      </Form.Item>

      <Form.List name="selections">
        {(selections, { add, remove }) => (
          <div className="xm-otel-selections">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <strong>Selections</strong>
              <XmButton
                size="small"
                onClick={() => {
                  add(newSelection());
                  setActiveSelection(selections.length);
                }}
              >
                Add selection
              </XmButton>
            </div>

            {!selections.length && (
              <Alert
                type="info"
                showIcon
                title="Add at least one selection"
                description="A selection is one subsystem plus the items, metrics and granularity to export. Add several to cover more subsystems."
              />
            )}

            <Collapse
              activeKey={activeSelection}
              onChange={(key) => setActiveSelection(+(Array.isArray(key) ? key.pop() : key))}
              items={selections.map(({ key, name }) => {
                const selection = form.getFieldValue(['selections', name]) as OtelSelectionFormValues;
                const scope = [
                  selection?.hw_type
                    ? architecture.hwTypeLabel(selection.hw_type)
                    : classes.find((entry) => entry.class === selection?.class)?.label ?? selection?.class,
                  architecture.subsystemLabel(selection?.subsystem, selection?.hw_type),
                ]
                  .filter(Boolean)
                  .join(' / ');

                const technology = licenseTechnology(selection?.class, selection?.hw_type);
                const unlicensed = !isLoadingLicensed && !!technology && !licensed.includes(technology);

                return {
                  key,
                  label: (
                    <Space size={6}>
                      {scope || `Selection #${name + 1}`}
                      {unlicensed && <Tag color="error" style={{ marginInlineEnd: 0 }}>no license</Tag>}
                    </Space>
                  ),
                  extra: (
                    <div onClick={(event) => event.stopPropagation()}>
                      <Button
                        size="small"
                        type="text"
                        icon={<DeleteOutlined />}
                        className="hover-danger"
                        onClick={() => {
                          remove(name);
                          setActiveSelection(Math.max(0, name - 1));
                        }}
                      />
                    </div>
                  ),
                  children: (
                    <OtelSelectionForm
                      name={name}
                      classes={classes}
                      isLoadingClasses={isLoadingClasses}
                      architecture={architecture}
                      licensed={licensed}
                      isLoadingLicensed={isLoadingLicensed}
                    />
                  ),
                };
              })}
            />
          </div>
        )}
      </Form.List>
    </>
  );
};

export default OtelDestinationForm;
