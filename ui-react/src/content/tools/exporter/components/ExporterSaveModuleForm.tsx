import { QuestionCircleOutlined } from '@ant-design/icons';
import { Export } from '@dto/exporter.dto';
import { Button, Checkbox, Form, FormInstance, Popover, Typography } from 'antd';
import { CheckboxChangeEvent } from 'antd/es/checkbox';
import { Dispatch, FC, SetStateAction, useEffect } from 'react';
import { useAppGlobStore } from 'src/appGlobalStore';
import { appendShareGroupToEmails } from 'src/component/emailGroups/XmEmailGroups';
import { XmSelect } from 'src/component/select/XmSelect';
import { RuleGroup } from 'src/component/selectItems/XmRuleList';

const { Text } = Typography;

const fileStorageContent = (
  <div>
    <p>Exporter files are stored in:</p>
    <p>
      <Text code>
        &lt;NG-HOME&gt;/server-nest/files/exporter/export-&lt;LABEL&gt;-&lt;TIMESTAMP&gt;.&lt;FORMAT&gt;
      </Text>
    </p>
    <p>
      (<Text code>NG-HOME</Text> is usually <Text code>/home/xormon/xormon-ng</Text>)
    </p>
  </div>
);

interface Props {
  form: FormInstance<
    Export & {
      rule: RuleGroup;
    }
  >;
  sendToMail: boolean;
  setIsFormEdited: Dispatch<SetStateAction<boolean>>;
  setSendToMail: Dispatch<SetStateAction<boolean>>;
  isRecurrence: boolean;
}

const ExporterSaveModuleForm: FC<Props> = ({
  form,
  sendToMail,
  setSendToMail,
  setIsFormEdited,
  isRecurrence,
}) => {
  const emailGroups = useAppGlobStore(s => s.emailGroups);
  // const sharedGroupOptions = GLOB.userInfo.groups;

  useEffect(() => {
    if (!sendToMail) {
      form.setFields([
        {
          name: ['recurrence', 'mail'],
          errors: [],
        },
      ]);
    }
  }, [form, sendToMail]);

  return (
    <>
      <Form.Item
        label={
          <>
            Save to File&nbsp;
            <Popover content={fileStorageContent} trigger='hover'>
              <Button
                type='text'
                size='small'
                icon={<QuestionCircleOutlined />}
                style={{ padding: 0, cursor: 'help' }}
              />
            </Popover>
          </>
        }
        name={['recurrence', 'file']}
        valuePropName='checked'
        style={{ marginBottom: 0 }}
      >
        <Checkbox
          onChange={() => {
            setIsFormEdited(true);
          }}
          disabled={!isRecurrence}
          data-testid="exporter-save-to-file-checkbox"
        />
      </Form.Item>
      <Form.Item
        label={
          <>
            Send to Mail&nbsp;
            <Popover
              content='You can create a new Email group in Reporter -> Email.'
              trigger='hover'
            >
              <Button
                type='text'
                size='small'
                icon={<QuestionCircleOutlined />}
                style={{ padding: 0, cursor: 'help' }}
              />
            </Popover>
          </>
        }
      >
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <div style={{ marginRight: '8px', flexShrink: 0 }}>
            <Checkbox
              checked={sendToMail}
              onChange={(e: CheckboxChangeEvent) => {
                setIsFormEdited(true);
                setSendToMail(e.target.checked);
                if (!e.target.checked) {
                  form.setFieldValue(['recurrence', 'mail'], undefined);
                }
              }}
              disabled={!isRecurrence}
              data-testid="exporter-send-to-mail-checkbox"
            />
          </div>
          <div style={{ flex: 1, position: 'relative' }}>
            <Form.Item
              name={['recurrence', 'mail']}
              rules={[
                {
                  required: sendToMail ? true : false,
                  message: 'Please input Email!',
                },
              ]}
              style={{ marginBottom: 0 }}
              noStyle
            >
              <XmSelect
                style={{ width: 266 }}
                options={appendShareGroupToEmails(emailGroups)}
                placeholder='Select Email groups'
                showSearch
                disabled={!sendToMail || !isRecurrence}
                fieldNames={{ value: 'mail_group_id' }}
                mode='multiple'
              />
            </Form.Item>
          </div>
        </div>
      </Form.Item>
    </>
  );
};

export default ExporterSaveModuleForm;
