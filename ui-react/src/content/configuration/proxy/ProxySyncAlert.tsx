import { SettingsItem, SettingsResponseDTO } from "@dto/settings.dto";
import { Button, Form } from "antd";
import { useForm } from "antd/es/form/Form";
import axios from "axios";
import { useEffect } from "react";
import { useAppGlobStore } from "src/appGlobalStore";
import { appendShareGroupToEmails } from "src/component/emailGroups/XmEmailGroups";
import { XmSelect } from "src/component/select/XmSelect";
import { useAbortController } from "src/hook/useAbortController";
import { Log } from "src/service/log.service";
import { getApi } from "src/util/apiCalls";

type ProxyAlertingSettingsApi = Pick<SettingsItem, 'PROXY_ALERTING_MAILS'>;
interface ProxySyncAlertForm {
  mail_groups: number[];
}

const ProxySyncAlert = () => {

  const mailGroupOptions = useAppGlobStore(s => s.emailGroups);
  const [form] = useForm<ProxySyncAlertForm>();
  const emailGroups = Form.useWatch('mail_groups', form);
  const { signal } = useAbortController();

  useEffect(() => {
    const getMails = async () => {
      const response = await getApi<SettingsResponseDTO>('/api/configuration/v1/settings', signal);
      const { data } = response.data;
      const { PROXY_ALERTING_MAILS } = data;
      form.setFieldsValue({
        mail_groups: PROXY_ALERTING_MAILS ? PROXY_ALERTING_MAILS.split(',').map(val => Number(val)) : []
      });
    };
    getMails().catch((error) => {
      if (!axios.isCancel(error)) Log.error('Failed to load Proxy Alerting Mails', error);
    });
  }, []);


  const onSubmit = async () => {
    try {
      const values = await form.validateFields();
      const { mail_groups } = values;
      const data: ProxyAlertingSettingsApi = {
        PROXY_ALERTING_MAILS: mail_groups?.length ? mail_groups.join(',') : ""
      };
      await axios.put('/api/configuration/v1/settings', data);
      Log.success('Proxy Alerting Mails updated successfully');
    } catch (error) {
      console.error(error);
      Log.error('Failed to update Proxy Alerting Mails', error);
    }
  };

  return (
    <Form
      form={form}
      style={{ height: '500px', padding: '20px', display: 'flex' }}
      onFinish={onSubmit}
    >
      <Form.Item name={"mail_groups"} label="Proxy Alerting Mails">
        <XmSelect
          style={{ width: '317px' }}
          options={appendShareGroupToEmails(mailGroupOptions)}
          placeholder='Select Email groups'
          allowClear
          showSearch
          fieldNames={{ value: 'mail_group_id' }}
          mode='multiple'
          ignoreReadonly
        />
      </Form.Item>
      <Form.Item style={{ marginLeft: "1em" }}>
        <Button type="primary" htmlType='submit'>Save</Button>
      </Form.Item>
    </Form>
  );
};

export default ProxySyncAlert;