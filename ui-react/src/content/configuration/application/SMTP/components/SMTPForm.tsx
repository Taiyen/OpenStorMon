import { BasicResponseDTO } from "@dto/basicResponse.dto";
import { SettingKey } from "@dto/settings.dto";
import { Button, Card, Form, Input, InputNumber, Space, Spin } from "antd";
import { AxiosError } from "axios";
import { FC, useEffect, useState } from "react";
import { XmSelect } from "src/component/select/XmSelect";
import { Log } from "src/service/log.service";
import { XmInputPassword } from "../../../../../component/inputPassword/XmInputPassword";
import { getSMTPInfoAPI, putSMTPInfoAPI } from "../api/SMTPapi";
import { SMTPData } from "../interface/SMTPtypes";
import SMTPModalMail from "./SMTPModalMail";

const emailRegex = /^[^\s@]+@[^\s@]+$/;

const SMTPForm: FC = () => {
  const [isRequiredForm, setIsRequiredForm] = useState(false);

  const [formSMTP] = Form.useForm<SMTPData>();
  const serverValue = Form.useWatch("SMTP_HOST", formSMTP);
  const encryptValue = Form.useWatch("SMTP_ENCRYPTION", formSMTP);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isDisabled, setIsDisabled] = useState(true);
  const [isBtnDisabled, setIsBtnDisabled] = useState(false);

  const keys = SettingKey.SMTP;

  const showModal = () => {
    setIsModalOpen(true);
  };

  const handleOk = () => {
    setIsModalOpen(false);
  };

  const handleCancel = () => {
    setIsModalOpen(false);
  };

  useEffect(() => {
    void getSmtpApi().then(() => {
      setIsLoading(false);
      if ((formSMTP.getFieldValue("SMTP_HOST") as string)?.length > 0) {
        setIsDisabled(true);
      } else {
        setIsDisabled(false);
      }
    });
  }, []);

  useEffect(() => {
    if (!!serverValue?.length) {
      setIsRequiredForm(true);
    } else {
      setIsRequiredForm(false);
    }
  }, [serverValue]);

  useEffect(() => {
    if (encryptValue === undefined) {
      formSMTP.setFieldValue("SMTP_ENCRYPTION", "none");
    }
  }, [encryptValue]);

  const getSmtpApi = async () => {
    try {
      const response = await getSMTPInfoAPI();
      formSMTP.setFieldsValue(response.data);
      if (formSMTP.getFieldValue("SMTP_PORT") === null) {
        formSMTP.setFieldValue("SMTP_PORT", "25");
      }
      if (
        formSMTP.getFieldValue("SMTP_ENCRYPTION") === null ||
        formSMTP.getFieldValue("SMTP_ENCRYPTION") === undefined
      ) {
        formSMTP.setFieldValue("SMTP_ENCRYPTION", "none");
      }
      setIsBtnDisabled(false);
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
    }
  };

  const onInputServer = () => {
    setIsBtnDisabled(true);
  };

  const onSubmitFormReporter = async (values: SMTPData) => {
    setIsLoading(true);
    let tmpData = { ...values };
    if (encryptValue === "none") {
      tmpData = { ...tmpData, SMTP_ENCRYPTION: null };
    }
    if (serverValue === "null" || serverValue === "") {
      tmpData = { ...tmpData, SMTP_PORT: null };
    }
    await putSMTPInfoAPI(tmpData)
      .then((response) => {
        setIsDisabled(true);
        setIsBtnDisabled(false);
        void Log.success(response.message);
      })
      .catch((error) => {
        const axiosError = error as AxiosError<BasicResponseDTO>;
        console.error(axiosError);
      })
      .finally(() => setIsLoading(false));
  };

  const onValuesChange = () => {
    setIsDisabled(false);
  };

  const validateServer = (_, value: string) => {
    const urlRegex =
      /[-a-zA-Z0-9@:%._\+~#=]{1,256}\.[a-zA-Z0-9()]{1,6}\b([-a-zA-Z0-9()@:%_\+.~#?&//=]*)?/gi;
    if (value && !urlRegex.test(value)) {
      return Promise.reject(new Error("Please input Server Address!"));
    }
    return Promise.resolve();
  };

  const onClear = async () => {
    setIsLoading(true);
    const resetFormObject = {
      SMTP_HOST: null,
      SMTP_PORT: null,
      SMTP_ENCRYPTION: "none",
      SMTP_USER: null,
      SMTP_PASS: null,
    };
    formSMTP.setFieldsValue(resetFormObject);
    await putSMTPInfoAPI(resetFormObject)
      .then((response) => {
        setIsDisabled(true);
        setIsBtnDisabled(false);
        void Log.success(response.message);
      })
      .catch((error) => {
        const axiosError = error as AxiosError<BasicResponseDTO>;
        console.error(axiosError);
      })
      .finally(() => setIsLoading(false));
  };

  return (
    <>
      <SMTPModalMail isModalOpen={isModalOpen} handleOk={handleOk} handleCancel={handleCancel} />
      <Spin description='Loading...' spinning={isLoading}>
        <Form
          form={formSMTP}
          onFinish={onSubmitFormReporter}
          onValuesChange={onValuesChange}
          layout='horizontal'
          autoComplete='off'
          initialValues={{ disabled: false }}
          size='small'
          labelCol={{ span: 9 }}
          className='xm-smtp-form'
        >
          <Card>
            <Form.Item
              name='SMTP_HOST'
              label='SMTP server address'
              rules={[{ validator: validateServer }]}
            >
              <Input onChange={onInputServer} allowClear maxLength={255} />
            </Form.Item>
            <Form.Item
              name='SMTP_PORT'
              label='SMTP port'
              initialValue={"25"}
              rules={[{ required: isRequiredForm, message: "Please input SMTP port!" }]}
            >
              <InputNumber stringMode min={0} max={65535} />
            </Form.Item>
            <Form.Item name='SMTP_ENCRYPTION' label='SMTP encryption'>
              <XmSelect options={[
                { label: 'none', value: 'none' },
                { label: 'TLS', value: 'tls' },
                { label: 'SSL', value: 'ssl' },
              ]} ignoreReadonly />
            </Form.Item>
            <Form.Item name='SMTP_USER' label='SMTP username'>
              <Input allowClear autoComplete='new-password' maxLength={70} />
            </Form.Item>
            <Form.Item name='SMTP_PASS' label='SMTP password'>
              <XmInputPassword
                autoComplete='new-password'
                minLength={4}
                maxLength={128}
                title='SMTP password'
                placeholder="Don't fill to keep current"
              />
            </Form.Item>
            <Form.Item
              label='Mail from'
              name={keys.get("MAIL_FROM")}
              rules={[
                { required: true, message: "Please input a valid email address!" },
                {
                  pattern: emailRegex,
                  message: "Please enter a valid email address!",
                },
                {
                  validator: (_, value: string) => {
                    if (/.*@localhost\..*/.test(value)) {
                      return Promise.reject(new Error("Adresses in format @localhost.* are invalid, please change it to @localhost"));
                    }
                    return Promise.resolve();
                  }
                }
              ]}
            >
              <Input title='Email address from which emails will appear to be sent' />
            </Form.Item>
          </Card>
          <Form.Item wrapperCol={{ span: 24 }} style={{ marginBottom: 0 }}>
            <Space size={10} style={{ float: 'right', marginTop: 11 }}>
              <Button size='middle' onClick={onClear}>
                Clear
              </Button>
              <Button
                disabled={isBtnDisabled || !serverValue?.length}
                size='middle'
                onClick={showModal}
              >
                Test sending e-mail
              </Button>
              <Button type='primary' size='middle' htmlType='submit' disabled={isDisabled}>
                Save configuration
              </Button>
            </Space>
          </Form.Item>
        </Form>
      </Spin>
    </>
  );
};
export default SMTPForm;
