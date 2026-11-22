import { DeleteOutlined, EditOutlined, MinusCircleOutlined, PlusOutlined, QuestionCircleOutlined } from '@ant-design/icons';
import { Group } from "@dto/groupsResponse.dto";
import { MailGroup } from '@dto/mailGroup.dto';
import { Button, Checkbox, Col, Form, Input, Popconfirm, Popover, Row, Space } from 'antd';
import { FC, useEffect, useState } from 'react';
import { useAppGlobStore } from 'src/appGlobalStore';
import { XmModal } from "src/component/modal/XmModal";
import { Label } from 'src/data/Label';
import { GLOB } from 'src/util/Glob';
import { BasicFormProps } from '../../data/props';
import { Log } from '../../service/log.service';
import { XmButton } from '../button/XmButton';
import { XmSelect } from '../select/XmSelect';
import { XmTableScope } from '../table/XmTable';
import './EmailGroups.less';
import { createMailGroup, deleteMailGroup, getEmails, updateMailGroup } from './emailGroupService';

export function appendShareGroupToEmails(mailGroupOptions: MailGroup[]) {
  const sharedGroupMap = new Map((GLOB.userInfo.groups ?? []).map(group => [group.group_id, group]));

  return mailGroupOptions.map((mailGroup) => {

    if (mailGroup.group_id || mailGroup.user_id) {
      return {
        ...mailGroup,
        label: getEmailLabelWithShareGroup(mailGroup, sharedGroupMap)
      };
    }

    return mailGroup;
  });
}

export function getEmailLabelWithShareGroup(mailGroup: MailGroup, sharedGroupMap?: Map<number, Group>) {
  if (mailGroup.group_id) {
    const sharedGroup = sharedGroupMap?.get(mailGroup.group_id) || GLOB.userInfo.groups?.find(g => g.group_id === mailGroup.group_id);
    return appendShareGroupToEmailLabel(mailGroup.label, sharedGroup?.name);
  } else if (mailGroup.username && mailGroup.username !== GLOB.userInfo.username) {
    return appendShareGroupToEmailLabel(mailGroup.label, 'u: ' + mailGroup.username);
  } else if (mailGroup.username && mailGroup.username === GLOB.userInfo.username) {
    return `${mailGroup.label} (${mailGroup.username})`;
  }
  return mailGroup.label;
}

function appendShareGroupToEmailLabel(emailLabel: string, groupName: string) {
  return `${emailLabel} [${groupName}]`;
}

export const XmEmailGroups: FC = () => {
  const emailGroups = useAppGlobStore(s => s.emailGroups);
  const updateEmailGroup = useAppGlobStore(s => s.updateEmailGroup);
  const addEmailGroup = useAppGlobStore(s => s.addEmailGroup);
  const removeEmailGroupID = useAppGlobStore(s => s.removeEmailGroup);
  const [tscope] = useState(() => new XmTableScope<MailGroup>());
  const [form] = Form.useForm<MailGroup>();
  const [modalVisible, setModalVisible] = useState(false);
  const [emailGroupInEdit, setEmailGroupInEdit] = useState<MailGroup>();
  const [isLoadingTable, setIsLoadingTable] = useState(false);

  const sharedGroupOptions = GLOB.userInfo.groups;

  useEffect(() => {
    if (!emailGroups.length) {
      void getDataEmails();
    }
  }, []);

  const getDataEmails = async () => {
    setIsLoadingTable(true);
    try {
      const response = await getEmails();
      useAppGlobStore.setState({ emailGroups: response.data.data });
    } catch (error) {
      console.error(error);
      Log.error('Failed to get email groups!', error);
    } finally {
      setIsLoadingTable(false);
    }
  };

  const handleCancelMailModal = () => {
    setModalVisible(false);
  };

  const submitNewMailGroupButton = (change: MailGroup) => {
    const group: MailGroup = form.getFieldsValue(true);
    if (group.mail_group_id) {
      void updateMailGroup(group).then(() => {
        updateEmailGroup(group);
        Log.info("Updated email group " + group.label);
        setModalVisible(false);
      });
    }
    else {
      void createMailGroup(group).then((response) => {
        const added = response.data.data;
        addEmailGroup(added);
        Log.info("Created email group " + added.label);
        setModalVisible(false);
      });
    }
  };

  const removeEmailGroup = (group: MailGroup) => {
    void deleteMailGroup(group.mail_group_id).then(() => {
      removeEmailGroupID(group.mail_group_id);
      Log.info("Deleted email group " + group.label);
    });
  };

  function showEmailDialog(group: MailGroup) {
    setEmailGroupInEdit(group);
    form.resetFields();
    form.setFieldsValue(group);
    setModalVisible(true);
  }

  const { readonly } = GLOB.userInfo;

  return (
    <div className="xm-email-groups-wrapper">
      <div style={{ marginBottom: 4, marginTop: 4 }}>
        <XmButton onClick={() => showEmailDialog({ mail_group_id: null, mails: [''] })}>New Email Group</XmButton>
      </div>

      <tscope.XmTable dataSource={[...emailGroups]} rowKey={r => r.mail_group_id} loading={isLoadingTable} fillHeight>
        <tscope.Col key='name' dataIndex='label' width="16em" minWidth="16em" title='Name' />
        <tscope.Col key='share' dataIndex='group_id' width="6em" minWidth="6em" number={false} title='Share' render={(value: number) => value ? (sharedGroupOptions?.find(opt => opt.group_id === value)?.name ?? '') : ''} />
        <tscope.Col dataIndex='mails' title='Emails' key='emails' minWidth="18em"
          render={(value, record) => record.mails.join(', ')} />
        <tscope.Col key="actions" plainRender={true}
          render={(value, record) => (<>
            <XmButton type="text" className='hover-info' icon={<EditOutlined />} title="Edit email group" onClick={() => showEmailDialog(record)} />
            <Popconfirm disabled={readonly} title={`Delete email group ${record.label}?`} onConfirm={() => removeEmailGroup(record)}>
              <XmButton type='text' className='hover-danger' icon={<DeleteOutlined />}></XmButton>
            </Popconfirm>
          </>)}
        />
      </tscope.XmTable>

      <p style={{ margin: '0.5em 1px' }}>{Label.SMTP_NOTE}</p>

      <XmModal title={(emailGroupInEdit?.mail_group_id ? 'Edit' : "Add") + " email group"} open={modalVisible} destroyOnHidden
        onCancel={handleCancelMailModal} footer={null} width={600} onOk={() => form.submit()}>
        <Form form={form} name='alertEmails' onFinish={submitNewMailGroupButton} {...BasicFormProps} labelCol={{ span: 9 }} wrapperCol={{ span: 15 }}>

          <Form.Item label='Email Group Name' name="label" rules={[
            { required: true, message: 'Please select email group name' },
            {
              validator: (rule, value: string) => {
                if (emailGroupInEdit.mail_group_id && value === emailGroupInEdit.label)
                  return Promise.resolve();
                if (emailGroups.some(mg => mg.label === value))
                  return Promise.reject(new Error(`Email group ${value} already exists!`));
                return Promise.resolve();
              }
            },
            GLOB.TitleCharactersValidatorRule
          ]}>
            <Input autoFocus />
          </Form.Item>

          <Form.Item label='Share with' name="group_id">
            <XmSelect
              placeholder="Select group"
              options={sharedGroupOptions}
              fieldNames={{ value: "group_id", label: "name" }}
              style={{ width: '100%' }}
              allowClear
            />
          </Form.Item>

          <Form.List
            name="mails"
            rules={[
              {
                validator: (_, emails: MailGroup['mails']) => {
                  if (!emails || emails.length < 1) {
                    return Promise.reject(new Error('At least 1 email'));
                  }
                  return Promise.resolve();
                },
              },
            ]}
          >
            {(fields, { add, remove }, { errors }) => (
              <Form.Item style={{ marginBottom: 0 }} label={<Button size="small" className="xm-card-button" onClick={() => add()}><PlusOutlined /> Email</Button>}>
                <div className='xm-form-list-emails'>
                  {fields.map(({ key, ...field }, index) => (
                    <Row key={key || index}>
                      <Col span={22}>
                        <Form.Item
                          {...field}
                          name={index}
                          validateTrigger={['onChange', 'onBlur']}
                          rules={[
                            {
                              required: true,
                              message: "Please input email or delete this field.",
                            },
                            {
                              whitespace: true,
                              type: 'email',
                              message: "Please input valid email address without whitespace characters.",
                            },
                          ]}
                        //noStyle
                        >
                          <Input placeholder="Enter email" style={{ width: '100%' }} />
                        </Form.Item>
                      </Col>
                      <Col span={2}>
                        {fields.length > 1 ? (
                          <MinusCircleOutlined className='hover-danger' title='Remove this email'
                            style={{ verticalAlign: 'bottom', marginLeft: '0.5em' }}
                            onClick={() => remove(field.name)}
                          />
                        ) : null}
                      </Col>
                    </Row>
                  ))}
                </div>
              </Form.Item>
            )}
          </Form.List>
          <Form.Item
            className='xm-form-item-send-ok'
            labelCol={{ span: 9 }}
            wrapperCol={{ span: 15 }}
            label={
              <>
                Send OK status for HW Event&nbsp;
                <Popover content={'Send information when the status changes back to OK.'} trigger='hover'>
                  <Button
                    type='text'
                    size='small'
                    icon={<QuestionCircleOutlined />}
                    style={{ padding: 0, cursor: 'help' }}
                  />
                </Popover>
              </>
            }
            name='send_ok'
            valuePropName='checked'
            style={{ marginBottom: 5 }}
          >
            <Checkbox defaultChecked />
          </Form.Item>
          <Form.Item
            labelCol={{ span: 9 }}
            wrapperCol={{ span: 15 }}
            label={
              <>
                Include tag information &nbsp;
                <Popover content={'Include tag information in the email.'} trigger='hover'>
                  <Button
                    type='text'
                    size='small'
                    icon={<QuestionCircleOutlined />}
                    style={{ padding: 0, cursor: 'help' }}
                  />
                </Popover>
              </>
            }
            name='include_tags'
            valuePropName='checked'
            style={{ marginBottom: 5 }}
          >
            <Checkbox defaultChecked={false} />
          </Form.Item>
          <Form.Item
            labelCol={{ span: 9 }}
            wrapperCol={{ span: 15 }}
            label={
              <>
                Send e-mail per item &nbsp;
                <Popover content={'Send e-mail per item.'} trigger='hover'>
                  <Button
                    type='text'
                    size='small'
                    icon={<QuestionCircleOutlined />}
                    style={{ padding: 0, cursor: 'help' }}
                  />
                </Popover>
              </>
            }
            name='send_per_item'
            valuePropName='checked'
            style={{ marginBottom: 5 }}
          >
            <Checkbox defaultChecked={false} />
          </Form.Item>
          <Form.Item wrapperCol={{ span: 24 }} style={{ marginBottom: 0 }}>
            <Space size={10} style={{ float: 'right' }}>
              <Button htmlType='button' onClick={handleCancelMailModal}>
                Cancel
              </Button>
              <Button type='primary' htmlType='submit'>
                Save
              </Button>
            </Space>
          </Form.Item>

        </Form>
      </XmModal>
    </div>
  );
};
