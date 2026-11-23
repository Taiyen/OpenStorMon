import { QuestionCircleOutlined } from '@ant-design/icons';
import { Export } from '@dto/exporter.dto';
import { Button, Checkbox, Form, FormInstance, Tooltip, TooltipProps } from 'antd';
import { CheckboxChangeEvent } from 'antd/es/checkbox';
import { CSSProperties, Dispatch, FC, PropsWithChildren, ReactNode, SetStateAction, useEffect } from 'react';
import { useAppGlobStore } from 'src/appGlobalStore';
import { appendShareGroupToEmails } from 'src/component/emailGroups/XmEmailGroups';
import { XmSelect } from 'src/component/select/XmSelect';
import { RuleGroup } from 'src/component/selectItems/XmRuleList';

const HELP_TRIGGER: TooltipProps['trigger'] = ['hover', 'focus'];

const HELP_STYLES = { root: { maxWidth: 'none' } } as const;

const ICON_BUTTON = { padding: 0, cursor: 'help' } as const;

export const HELP_PARAGRAPH: CSSProperties = { margin: 0 };

export const HELP_CODE: CSSProperties = {
  padding: '0.1em 0.4em',
  fontFamily: 'monospace',
  background: 'rgba(255, 255, 255, 0.15)',
  border: '1px solid rgba(255, 255, 255, 0.25)',
  borderRadius: 3,
};

interface HelpProps {
  readonly content: ReactNode;
  readonly placement?: TooltipProps['placement'];
}

export const XmHelpTooltip: FC<PropsWithChildren<HelpProps>> = ({ content, placement, children }) => (
  <Tooltip title={content} placement={placement} trigger={HELP_TRIGGER} styles={HELP_STYLES}>
    {children ?? (
      <Button
        type='text'
        size='small'
        icon={<QuestionCircleOutlined />}
        style={ICON_BUTTON}
        aria-label='Field help'
      />
    )}
  </Tooltip>
);

export const XmFileStorageHelp: FC<{ readonly tool: string; readonly path: string; }> = ({ tool, path }) => (
  <div>
    <p style={HELP_PARAGRAPH}>{tool} files are stored in:</p>
    <p style={HELP_PARAGRAPH}>
      <code style={HELP_CODE}>{path}</code>
    </p>
    <p style={HELP_PARAGRAPH}>
      (<code style={HELP_CODE}>NG-HOME</code> is usually{' '}
      <code style={HELP_CODE}>/home/xormon/xormon-ng</code>)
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
            <XmHelpTooltip
              content={
                <XmFileStorageHelp
                  tool='Exporter'
                  path='<NG-HOME>/server-nest/files/exporter/export-<LABEL>-<TIMESTAMP>.<FORMAT>'
                />
              }
            />
          </>
        }
        name={['recurrence', 'file']}
        valuePropName='checked'
        style={{ marginBottom: 8 }}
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
            <XmHelpTooltip content='You can create a new Email group in Reporter -> Email.' />
          </>
        }
        style={{ marginBottom: 0 }}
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
