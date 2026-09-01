import { UploadOutlined } from "@ant-design/icons";
import { BasicResponseDTO } from "@dto/basicResponse.dto";
import { CustomTaskDTO } from "@dto/customTask.dto";
import { Button, Form, Input, Upload, UploadFile, UploadProps } from "antd";
import { RcFile } from "antd/es/upload";
import { AxiosError } from "axios";
import { FC, useEffect, useState } from "react";
import { useAppGlobStore } from "src/appGlobalStore";
import { XmModal } from "src/component/modal/XmModal";
import { XmSelect } from "src/component/select/XmSelect";
import { BasicFormProps } from "src/data/props";
import { Log } from "src/service/log.service";
import { editCustomTask, postCustomTaskFile } from "../../api/CustomTaskAPI";

interface Props {
  isModalVisible: boolean;
  customTaskInEdit: CustomTaskDTO;
  setCustomTasks: React.Dispatch<React.SetStateAction<CustomTaskDTO[]>>;
  setModalVisible: React.Dispatch<React.SetStateAction<boolean>>;
  setCustomTaskInEdit: React.Dispatch<React.SetStateAction<CustomTaskDTO>>;
}

// TODO refactor: deconstruct props in func header
export const CustomTaskForm: FC<Props> = (props) => {

  const { isModalVisible, customTaskInEdit, setModalVisible, setCustomTasks, setCustomTaskInEdit } = props;

  const [form] = Form.useForm<CustomTaskDTO>();
  const [uploadFile, setUploadFile] = useState<UploadFile>(null);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState<string>("");

  // TODO refactor: unnecessary useWatch
  const name = Form.useWatch("name", form);
  const mailGroups = Form.useWatch("mailGroups", form);


  const emailGroups = useAppGlobStore(s => s.emailGroups);

  // TODO refactor: why are props of Upload comp defined there?
  const uploadProps: UploadProps = {
    beforeUpload: (file) => {
      if (!file.name.endsWith('.gz')) {
        console.error(`${file.name} is not a *.gz file`);
        setMessage(`${file.name} is not a *.gz file`);
        return Upload.LIST_IGNORE;
      } else { // TODO refactor: unnecessary else part
        setMessage("");
        setUploadFile(file);
      }
      return false;
    },
    onRemove: () => {
      setUploadFile(null);
      setMessage("");
    },
    maxCount: 1
  };

  // TODO refactor: unnecessary useEffect
  useEffect(() => {
    if (customTaskInEdit) {
      form.resetFields();
      form.setFieldsValue(customTaskInEdit);
      setModalVisible(true);
    }
  }, [customTaskInEdit]);

  const submitFile = async () => {
    if (!uploadFile && !customTaskInEdit) {
      setMessage("Please select file");
      return;
    }
    if (!mailGroups) {
      setMessage('Please select mail group!');
      return;
    }
    setUploading(true);
    if (customTaskInEdit) {
      try {
        const responseData = await editCustomTask({
          custom_task_id: customTaskInEdit.custom_task_id,
          name: name, // TODO refactor: name: name => name
          mailGroups: mailGroups // TODO refactor: mailGroups: mailGroups => mailGroups
        });
        setCustomTasks((tasks) => [...tasks.filter((task) => task.custom_task_id !== customTaskInEdit.custom_task_id), responseData.data]);
        Log.info("Updated custom task " + responseData.data.name);
      } catch (error) {
        Log.error("Updating custom task failed", error);
      }
    } else {
      const formData = new FormData();
      formData.append('file', uploadFile as RcFile);
      formData.append("name", name);
      formData.append("mailGroups", JSON.stringify(mailGroups));
      try {
        const responseData = await postCustomTaskFile(formData);
        setCustomTasks((tasks) => [...tasks, responseData.data]);
        Log.info("Created custom task " + responseData.data.name);
      } catch (error) {
        const axiosError = error as AxiosError<BasicResponseDTO>;
        Log.error("Updating custom task failed", axiosError);
      }
    }
    setMessage("");
    setUploading(false);
    form.resetFields();
    setCustomTaskInEdit(null);
    setModalVisible(false);
  };

  return (
    <XmModal
      title={(customTaskInEdit ? "Edit" : "New") + " Custom Report"}
      open={isModalVisible}
      onCancel={() => {
        setModalVisible(false);
        setCustomTaskInEdit(null);
        form.resetFields();
      }
      }
      onOk={async () => {
        try {
          await form.validateFields(); // TODO refactor: unused var
          await submitFile();
        } catch { }
      }}
    >
      <Form
        form={form}
        name={"customJobForm"}
        {...BasicFormProps}
        labelCol={{ span: 6 }}
        wrapperCol={{ span: 20 }}
      >
        <Form.Item
          label='Report File'
          name="c_job_file"
          rules={[{ required: (customTaskInEdit ? false : true), message: 'Please select custom task file!' }]}
        >
          <Upload
            {...uploadProps}
          >
            <Button
              className='xm-vmware-container'
              icon={<UploadOutlined />}
              disabled={uploading}
            >
              Select File
            </Button>
            <span className="upload-label">file type: *.gz</span>
          </Upload>
        </Form.Item>
        <Form.Item
          label='Report Name'
          name="name"
          rules={[{ required: true, message: 'Please fill custom report name!' }]}
        >
          <Input
            placeholder="Custom Report Name"
          />
        </Form.Item>
        <Input.Group>
          <Form.Item
            label='Mail Groups'
            name="mailGroups"
            rules={[{ required: true, message: 'Please select mail group!' }]}
          >
            <XmSelect
              placeholder="Select Email Group"
              options={emailGroups}
              showSearch
              allowClear
              fieldNames={{ value: "mail_group_id", label: "label" }}
              mode="multiple"
              ignoreReadonly
            />
          </Form.Item>
        </Input.Group>
      </Form>
      {
        message !== "" &&
        <span
          className="cjob-error-message"
        >
          {message}
        </span>
      }
    </XmModal>
  );

};