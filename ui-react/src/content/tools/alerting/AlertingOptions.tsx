import { SanPortAlertMode, SettingKey, SettingsItem } from "@dto/settings.dto";
import { Button, Card, Form, Input, Radio, Space, Tooltip } from "antd";
import { useForm } from "antd/es/form/Form";
import { FC, useContext, useEffect } from "react";
import { XmInputNumberUnit } from "src/component/compactAddon/XmInputNumberUnit";
import { XmHelp } from "src/component/help/XmHelp";
import { BasicFormProps } from "../../../data/props";
import { Log } from "../../../service/log.service";
import { saveSettings } from "../../../service/settings.service";
import { AlertingGlobalContext } from "./Alerting";
import { AlertTableData } from "./AlertingTypes";

const SanPortRadioGroup: FC<{ value?: SanPortAlertMode; onChange?: (e: any) => void }> = ({ value, onChange }) => (
  <Space align="center" size={8}>
    <Radio.Group value={value} onChange={onChange} buttonStyle="solid">
      <Tooltip placement="bottom" mouseLeaveDelay={0} title="A HW alert is not sent when a port status is changed">
        <Radio.Button value={SanPortAlertMode.DEFAULT}>Default</Radio.Button>
      </Tooltip>
      <Tooltip placement="bottom" mouseLeaveDelay={0} title="A HW alert is sent when a port goes to offline">
        <Radio.Button value={SanPortAlertMode.OFFLINE}>Offline</Radio.Button>
      </Tooltip>
      <Tooltip placement="bottom" mouseLeaveDelay={0} title="A HW alert is sent when a port goes from green to any other status">
        <Radio.Button value={SanPortAlertMode.ANY_CHANGE}>Any change</Radio.Button>
      </Tooltip>
    </Radio.Group>
    <XmHelp href="https://xormon.com/alerting.php#EventSAN" />
  </Space>
);

export const AlertingOptions: FC = props => {

  const [form] = useForm<SettingsItem>();
  const context = useContext(AlertingGlobalContext);
  const keys = SettingKey.ALERTING;
  const eventIntervalKey = SettingKey.GLOB.get('EVENT_INTERVAL');

  useEffect(() => {
    const eventInterval = Number(context[0].settingsAll[eventIntervalKey]) || 60;
    form.setFieldsValue({ ...context[0].settingsAlerting, [eventIntervalKey]: eventInterval });
  }, [context[0]]);

  function saveCfg(values: SettingsItem) {
    // Saved apart, the backend audits a request only against the prefix of its first key.
    const { [eventIntervalKey]: eventInterval, ...alertingValues } = values;
    void Promise.all([
      saveSettings(alertingValues),
      saveSettings({ [eventIntervalKey]: eventInterval }),
    ]).then(() => {
      Log.info('Settings saved');
    });
  }

  return <Card className='xm-alerting-form-card' title="Options">
    <Form className='xm-form xm-form-no-message xm-form-space' {...BasicFormProps}
      labelCol={{ span: 8 }} wrapperCol={{ span: 16 }}
      form={form} onFinish={saveCfg}>

      {/* <Tooltip placement="top" styles={{ container: { width: 'max-content' } }}
        title={<div>Call this script from nrpe.cfg: bin/check_lpar2rrd<br />More details on <a href="https://xormon.com/nagios.php"
          target='_blank'>https://xormon.com/nagios.php</a></div>}>
        <Form.Item name={keys.get('NAGIOS')} label="Nagios alerting" rules={[{ required: true }]} valuePropName='checked' initialValue={true}>
          <Switch />
        </Form.Item>
      </Tooltip>

      <Tooltip mouseLeaveDelay={0} styles={{ container: { width: 'max-content' } }} title={<div>It will be called once an alarm appears with these 5 parameters:
        <br />
        <pre>script.sh  [storage] [volume] [metric] [actual value] [limit]</pre>- you can use
        <b>bin/external_alert_example.sh</b> as an example
        <br />- script must be placed in <b>LPAR2RRD_HOME/bin</b> and path start with <b>bin/</b></div>}>
        <Form.Item className="xm-form-item-extra" name={keys.get('SCRIPT')} label="External script for alerting" dependencies={[keys.get('IS_SCRIPT')]}
          extra={<Form.Item valuePropName='checked' name={keys.get('IS_SCRIPT')}>
            <Checkbox onChange={e => setIsScript(e.target.checked)}>Enabled</Checkbox>
          </Form.Item>}>
          <Input placeholder="path to script" disabled={!isScript} />
        </Form.Item>
      </Tooltip> */}

      <Tooltip mouseLeaveDelay={0} styles={{ container: { width: 'max-content' } }} title={<div>Time range for the graph included in the email alert.
        <br />[1-256]<br />Example:<br />8 - last 8 hours in the graph</div>}>
        <Form.Item name={keys.get('INCLUDE_GRAPHS')} label="Email alert graph time range" rules={[{ required: true, min: 0, max: 256, type: 'number' }]}>
          <XmInputNumberUnit placeholder="duration in hours" min={1} max={256} unit='hours' style={{ width: '100%' }} />
        </Form.Item>
      </Tooltip>

      <Tooltip mouseLeaveDelay={0} styles={{ container: { width: 'max-content' } }} title={<div>Default time in minutes which says how often you should be alerted.
        <br />You can specify different value in <b>alert repeat time</b> column of each ALERT.
        <br />[5 - ∞]</div>}>
        <Form.Item name={keys.get('REPEAT_TIME')} label="Default repeat time" rules={[{ required: true, min: 5, type: 'number' }]}>
          <XmInputNumberUnit min={AlertTableData.MIN_REPEAT} placeholder="alerting email frequency" unit='min' style={{ width: '100%' }} />
        </Form.Item>
      </Tooltip>

      <Tooltip mouseLeaveDelay={0} styles={{ container: { width: 'max-content' } }}
        title={<div>How long a threshold must be exceeded to trigger an alert (5-120).<br />
          Can be configured individually for each alert.</div>}>
        <Form.Item name={keys.get('PEAK_TIME')} label="Default duration time" rules={[{ required: true, min: 5, max: 120, type: 'number' }]}>
          <XmInputNumberUnit placeholder="duration of peak to alert" min={5} max={120} unit='min' style={{ width: '100%' }} />
        </Form.Item>
      </Tooltip>

      <Tooltip mouseLeaveDelay={0} styles={{ container: { width: 'max-content' } }}
        title={<div>Links from alert emails will point to this page.</div>}>
        <Form.Item name={keys.get('XORMON_URL')} label="OpenStorMon web UI URL">
          <Input placeholder="https://xormon.example.com" />
        </Form.Item>
      </Tooltip>

      {/* <Tooltip placement="bottom" styles={{ container: { width: 'max-content' } }}
        title={<div>This is integration with AlarmsOne from <a href="https://www.manageengine.com/alarmsone"
          target="_blank">https://www.manageengine.com/alarmsone</a>.</div>}>
        <Form.Item name={keys.get('ALARMONE_URL')} label="AlarmsOne URL">
          <Input placeholder="http://alarms.one" />
        </Form.Item>
      </Tooltip> */}

      <Tooltip mouseLeaveDelay={0} styles={{ container: { width: 'max-content' } }} title={<div>Default number of days the alerting history is kept for.</div>}>
        <Form.Item name={keys.get('HISTORY_RETENTION')} label="History retention" rules={[{ required: true, min: 1, type: 'number' }]}>
          <XmInputNumberUnit min={1} placeholder="duration in days" unit='days' style={{ width: '100%' }} />
        </Form.Item>
      </Tooltip>

      <Tooltip mouseLeaveDelay={0} styles={{ container: { width: 'max-content' } }}
        title={<div>How long after a status change the HW event is sent.<br />Allowed range: 5–60 min.</div>}>
        <Form.Item name={eventIntervalKey} label="HW Event interval" rules={[{ required: true, min: 5, max: 60, type: 'number' }]}>
          <XmInputNumberUnit placeholder="HW event delay" min={5} max={60} unit='min' style={{ width: '100%' }} />
        </Form.Item>
      </Tooltip>

      <Tooltip mouseLeaveDelay={0} styles={{ container: { width: 'max-content' } }}
        title={<div>Controls when a HW alert is sent based on SAN port status changes.<br />Hover each option for details.</div>}>
        <Form.Item name={keys.get('SAN_PORT_ALERT_MODE')} label="SAN port HW alerting" initialValue={SanPortAlertMode.DEFAULT}>
          <SanPortRadioGroup />
        </Form.Item>
      </Tooltip>

      <div className="xm-alerting-form-footer">
        <Button type="primary" htmlType="submit">Save</Button>
      </div>

    </Form>
  </Card>;
};
