import { ConfPorterDTO } from "@dto/confporter.dto";
import { Card, Form, Input, Switch } from "antd";
import axios, { AxiosResponse } from "axios";
import { FC, useEffect, useState } from "react";
import { XmModal } from "src/component/modal/XmModal";
import { XmSpinner } from "src/component/spinner/XmSpinner";
import { Log } from "src/service/log.service";
import Confport from "./Confport";

interface Props {
  isModalOpen: boolean;
  setIsModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

export interface FieldData {
  name: string | number | (string | number)[];
  value?: unknown;
  touched?: boolean;
  validating?: boolean;
  errors?: string[];
}

const CONFPORTER_EXPORT_URL = "/api/confporter/v1/export";


const processFileDownload = (data: Blob) => {
  const href = window.URL.createObjectURL(data);

  const anchorElement = document.createElement('a');

  anchorElement.href = href;
  anchorElement.download = "configuration.tar.gz.gpg";

  document.body.appendChild(anchorElement);
  anchorElement.click();

  document.body.removeChild(anchorElement);
  window.URL.revokeObjectURL(href);
};

const ExportForm: FC<Props> = ({ isModalOpen, setIsModalOpen }) => {

  const [currentKeys, setCurrentKeys] = useState([]);
  const [isLoading, setIsLoading] = useState(false);


  const [form] = Form.useForm();
  const export_all = Form.useWatch("export_all", form);
  const password = Form.useWatch("password", form);

  const fields: FieldData[] = [
    { name: "export_all" },
    { name: "current_keys" },
    { name: "password" }
  ];

  useEffect(() => {
    if (currentKeys.length > 0) {
      form.setFields([{ name: "export_tree_keys", errors: [] }]);
    }
  }, [currentKeys, form]);

  const getExportedConfiguration = async (body: ConfPorterDTO) => {
    try {
      const response = await axios.post<Blob, AxiosResponse<Blob, ConfPorterDTO>, ConfPorterDTO>(
        CONFPORTER_EXPORT_URL,
        body,
        {
          responseType: 'blob'
        }
      );
      return response.data;
    } catch (error) {
      console.error(error);
      Log.error("Failed to export configuration", error);
      return null;
    }
  };

  const fetchExportFiles = async () => {

    if (export_all || currentKeys.length) {
      setIsLoading(true);
      const blob = await getExportedConfiguration({
        keys: currentKeys,
        password: password,
        exportAll: export_all
      });
      if (blob) {
        processFileDownload(blob);
        form.resetFields();
      }
      onCancel();
    } else {
      form.setFields([
        { name: "export_tree_keys", errors: ["Please click export all or select items from tree."] },
      ]);
    }
  };

  const onCancel = () => {
    setIsModalOpen(false);
    setCurrentKeys([]);
    setIsLoading(false);
  };

  const onOk = async () => {
    //check required fields
    if (!password) {
      form.setFields([
        { name: "password", errors: ["Please input encryption password!"] },
      ]);
      return;
    }

    await fetchExportFiles();
    //onCancel();
  };

  return (
    <>
      {
        isModalOpen && (
          <XmModal
            title="Export your OpenStorMon instance"
            open={isModalOpen}
            onOk={() => onOk()}
            onCancel={() => onCancel()}
            width={450}
            okText="Export"
          >
            <Form
              form={form}
              fields={fields}
            >
              <Card >
                <Form.Item
                  label="Export All"
                  name="export_all"
                  style={{ margin: "0" }}
                >
                  <Switch checked={export_all} onChange={(checked, event) => {
                    form.setFieldValue("export_all", checked);
                  }} />
                </Form.Item>
              </Card>
              {!export_all &&
                <Card
                  title="Export Selection"
                  styles={{ body: { paddingLeft: "1em" } }}
                >
                  <Form.Item
                    name="export_tree_keys"
                  >
                    <Confport
                      setCurrentKeys={setCurrentKeys}
                      currentKeys={currentKeys}
                    />
                  </Form.Item>
                </Card>
              }
              <Card
                title="Encryption Settings"
              >
                <Form.Item
                  label="Encryption Password"
                  name="password"
                  style={{ margin: "0" }}
                  rules={[{ required: true, message: "Please input encryption password!" }]}
                >
                  <Input.Password autoComplete='new-password' />
                </Form.Item>
              </Card>
            </Form>
            {isLoading ? <XmSpinner className="spinne" /> : null}
          </XmModal>
        )
      }
    </>
  );
};

export default ExportForm;
