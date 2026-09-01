import { SettingKey, SettingsItem } from '@dto/settings.dto';
import { Button, Card, Form, Input, Switch, Tooltip } from 'antd';
import { FormProps, useForm } from 'antd/es/form/Form';
import { AxiosError } from 'axios';
import { useEffect, useRef, useState } from 'react';
import { XmHelp } from 'src/component/help/XmHelp';
import { BasicFormProps } from 'src/data/props';
import { Log } from 'src/service/log.service';
import { Deferred } from 'src/util/Deferred';
import { getSettings, saveSettings, testSettings } from "../../../service/settings.service";

const deferred = new Deferred();
export const ServiceNow = () => {
  const [form] = useForm<SettingsItem>();
  const keys = SettingKey.SERVICENOW;
  const [isRequired, setIsRequired] = useState(false);
  const [useProxy, setUseProxy] = useState(false);
  const controller = useRef<AbortController>();

  useEffect(() => {
    getSettings(keys.PREFIX).then(response => {
      const settings = response.data.data;
      keys.reType(settings);
      deferred.resolve(settings);
      form.setFieldsValue(settings);
      if (settings.SERVICENOW_INSTANCE)
        setIsRequired(true);

      if (settings.SERVICENOW_PROXY)
        setUseProxy(true);
    }).catch(
      (reason: AxiosError) => deferred.reject(reason)
    );

    return () => {
      controller.current?.abort();
      deferred.reset();
    };
  }, []);

  function saveCfg(values: SettingsItem) {
    void saveSettings(values).then(() => {
      Log.info('Settings saved');
    });
  }

  function testCfg() {
    controller.current?.abort();
    controller.current = new AbortController();
    void testSettings(controller.current).then(() => {
      Log.info('Test resulted in success');
    });
  }

  const rootDomain = form.getFieldValue('SERVICENOW_INSTANCE') ? `${form.getFieldValue('SERVICENOW_INSTANCE')}.service-now.com` : undefined;
  const customDomain = form.getFieldValue('SERVICENOW_CUSTOM') ? `${form.getFieldValue('SERVICENOW_INSTANCE')}.service-now.com/${form.getFieldValue('SERVICENOW_CUSTOM')}` : undefined;


  const handleChange: FormProps<SettingsItem>['onValuesChange'] = (_, values) => {
    setIsRequired(!!(values.SERVICENOW_INSTANCE || values.SERVICENOW_PASS || values.SERVICENOW_USER));
  };

  return (
    <div style={{ position: 'relative', width: '100%', maxWidth: '50em' }}>
      <div style={{ position: 'absolute', top: -30, right: -8, zIndex: 1 }}>
        <XmHelp href='https://xormon.com/alerting-integrations.php#servicenow' />
      </div>
      <Form<SettingsItem> className='xm-form xm-form-no-message xm-form-space'
        {...BasicFormProps}
        style={{ minHeight: '20em', marginTop: 30 }}
        form={form} onFinish={saveCfg}
        onValuesChange={handleChange}
      >
        {rootDomain ?
          <Tooltip mouseLeaveDelay={.5} overlayInnerStyle={{ width: 'max-content' }} title={
            <a href={`https://${rootDomain}/api/global/em/jsonv2`} target="_blank">{rootDomain}</a>}>
            <Form.Item name={keys.get('INSTANCE')} label="Instancename" rules={[{ required: isRequired }]}>
              <Input style={{ width: '100%' }} />
            </Form.Item>
          </Tooltip> :
          <Form.Item name={keys.get('INSTANCE')} label="Instancename" rules={[{ required: isRequired }]}>
            <Input style={{ width: '100%' }} />
          </Form.Item>
        }
        <Form.Item name={keys.get('USER')} label="User" rules={[{ required: isRequired }]}>
          <Input style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name={keys.get('PASS')} label="Password" rules={[{ required: isRequired }]}>
          <Input.Password style={{ width: '100%' }} autoComplete='new-password' />
          {/* <Input.Password style={{ width: '100%' }} placeholder='Keep current by not modifying' /> */}
        </Form.Item>
        {rootDomain && customDomain ?
          <Tooltip mouseLeaveDelay={.5} overlayInnerStyle={{ width: 'max-content' }} title={
            <a href={`https://${customDomain}`} target="_blank">{customDomain}</a>}>
            <Form.Item name={keys.get('CUSTOM')} label="Custom URL">
              <Input style={{ width: '100%' }} />
            </Form.Item>
          </Tooltip> :
          <Tooltip mouseLeaveDelay={.5} overlayInnerStyle={{ width: 'max-content' }} title="This custom URL overwrites default URL. https://<instancename>.service-now.com/<customUrl>">
            <Form.Item name={keys.get('CUSTOM')} label="Custom URL">
              <Input style={{ width: '100%' }} />
            </Form.Item>
          </Tooltip>
        }
        <Form.Item name={keys.get('TYPE')} label="Type">
          <Input style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name={keys.get('CLASS')} label="Event Class" >
          <Input style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name={keys.get('MESSAGE')} label="Message" >
          <Input style={{ width: '100%' }} />
        </Form.Item>
        <Tooltip mouseLeaveDelay={.5} overlayInnerStyle={{ width: 'max-content' }} title="Send information when the status changes back to OK.">
          <Form.Item
            label='Send OK status'
            name={keys.get('SEND_OK')}
            valuePropName='checked'
          >
            <Switch />
          </Form.Item>
        </Tooltip>
        <Form.Item
          label='Use Proxy'
          name={keys.get('PROXY')}
          valuePropName='checked'
        >
          <Switch onChange={(checked: boolean) => setUseProxy(checked)} />
        </Form.Item>
        {useProxy &&
          <Card title="Service Now Proxy Settings" size="small" style={{ marginTop: '1em', marginBottom: '1em' }}>
            <Form.Item name={keys.get('PROXY_HOST')} label="Proxy Host" rules={[{ required: true }]}>
              <Input style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name={keys.get('PROXY_PORT')} label="Proxy Port" rules={[{ required: true }]}>
              <Input style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name={keys.get('PROXY_USER')} label="Proxy User" >
              <Input style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name={keys.get('PROXY_PASS')} label="Proxy Password" >
              <Input.Password style={{ width: '100%' }} autoComplete='new-password' />
            </Form.Item>
            <Tooltip mouseLeaveDelay={.5} overlayInnerStyle={{ width: 'max-content' }} title="If enabled, HTTPS will be used to connect to the proxy server.">
              <Form.Item name={keys.get('PROXY_SSL')} label="Proxy SSL" valuePropName='checked' >
                <Switch />
              </Form.Item>
            </Tooltip>
          </Card>
        }
        <Button type="primary" htmlType="submit" style={{ float: 'right', marginTop: '0.5em' }}>Save</Button>
        <Button type="primary" onClick={testCfg} style={{ float: 'right', margin: '.5em .5em 0 0' }}>Test</Button>
      </Form>
    </div>
  );
};
