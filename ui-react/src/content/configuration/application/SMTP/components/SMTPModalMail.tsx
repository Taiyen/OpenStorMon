import { BasicResponseDTO } from "@dto/basicResponse.dto";
import { Button, Form, Input } from "antd";
import { AxiosError } from "axios";
import { FC, useState } from "react";
import { XmModal } from "src/component/modal/XmModal";
import { Log } from "src/service/log.service";
import { putSMTPemailAPI } from "../api/SMTPapi";
import { Email, ModalEmail } from "../interface/SMTPtypes";

const SMTPModalMail: FC<ModalEmail> = (props) => {
  const { isModalOpen, handleOk, handleCancel } = props;

  const [isValidForm, setIsValidForm] = useState(false);

  const [formEmail] = Form.useForm<Email>();

  const [isLoading, setIsLoading] = useState(false);

  const handlerInputMail = async () => {
    try {
      await formEmail.validateFields();
      setIsValidForm(formEmail.isFieldsTouched());
    } catch {
      setIsValidForm(false);
    }
  };

  const onFinish = async () => {
    if (!isValidForm || isLoading) return;

    setIsLoading(true);
    try {
      const response = await putSMTPemailAPI(formEmail.getFieldsValue());
      handleOk();
      Log.success(response.message);
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
    } finally {
      setIsLoading(false);
      formEmail.resetFields();
      setIsValidForm(false);
    }
  };

  const onCancel = () => {
    formEmail.resetFields();
    handleCancel();
    setIsValidForm(false);
    setIsLoading(false);
  };

  return (
    <XmModal
      width={380}
      title='E-mail address to send test message to'
      open={isModalOpen}
      onOk={onFinish}
      onCancel={onCancel}
      footer={[
        <Button key='back' onClick={onCancel}>
          Cancel
        </Button>,
        <Button key='submit' type='primary' onClick={onFinish} disabled={!isValidForm} loading={isLoading}>
          Submit
        </Button>,
      ]}
      className='xm-smtp-modal'
    >
      <Form onFinish={onFinish} form={formEmail} labelCol={{ span: 4 }}>
        <Form.Item
          name='mail'
          label='E-mail'
          rules={[
            {
              type: "email",
              message: "The input is not valid E-mail!",
            },
            {
              required: true,
              message: "Please input your E-mail!",
            },
          ]}
        >
          <Input allowClear onChange={handlerInputMail} maxLength={254} />
        </Form.Item>
      </Form>
    </XmModal>
  );
};
export default SMTPModalMail;
