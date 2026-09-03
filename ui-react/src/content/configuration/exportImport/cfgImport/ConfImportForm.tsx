import { UploadOutlined } from '@ant-design/icons';
import { Button, Card, Form, Input, Popconfirm, Progress, Upload } from 'antd';
import { RcFile, UploadFile, UploadProps } from 'antd/es/upload';
import { FC, useEffect, useState } from 'react';
import { XmModal } from "src/component/modal/XmModal";
import { XmSpinner } from 'src/component/spinner/XmSpinner';
import { Log } from 'src/service/log.service';
import { postApi } from 'src/util/apiCalls';
import { FieldData } from '../cfgExport/ExportForm';
import ConfImportResult from './ConfImportResult';

interface Props {
  isModalOpen: boolean;
  setIsModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

const CONFPORTER_IMPORT_URL = "/api/confporter/v1/import";

const ConfImportForm: FC<Props> = ({ isModalOpen, setIsModalOpen }) => {

  const [isLoading, setIsLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [importing, setImporting] = useState(false);
  const [uploadFile, setUploadFile] = useState<UploadFile>(null);
  const [isOpenPopup, setIsOpenPopup] = useState(false);

  const [isImporting, setIsImporting] = useState(false);
  const [form] = Form.useForm();

  const password = Form.useWatch("password", form);

  const handleUpload = async () => {
    setIsLoading(true);

    const formData = new FormData();
    formData.append("file", uploadFile as RcFile);
    try {
      const response = await postApi(CONFPORTER_IMPORT_URL, formData, {
        onUploadProgress: (progressEvent) => {
          const progress = Math.round((progressEvent.loaded / progressEvent.total) * 100);
          setProgress(progress);
        },
      });

      if (response.status === 200) {
        setImporting(true);
      }

    } catch (error) {
      if (error.status && error.status === 418) {
        Log.error("Provided password is incorrect", error);
        form.setFields([{ name: "password", errors: ["Provided password is incorrect"] }]);
      } else {
        Log.error("Failed to upload configuration", error);
      }
    } finally {
      setIsLoading(false);
    }
  };


  const fields: FieldData[] = [
    { name: "import_file" },
    { name: "password" }
  ];

  const onCancel = () => {
    form.resetFields();
    setIsModalOpen(false);
    setIsLoading(false);
  };

  const handleOpenChange = (newOpen: boolean) => {
    setIsOpenPopup(newOpen);
  };

  const onOk = async () => {
    setIsLoading(true);
    setIsOpenPopup(false);
    if (password) {
      await handleUpload();

    } else {
      form.setFields([{ name: "password", errors: ["Please input decryption password!"] }]);
    }
    setIsLoading(false);
    //onCancel();
  };

  const propsUpload: UploadProps = {
    onChange(info) {
      setProgress(0);
    },
    beforeUpload: (file) => {
      const isValidType = file.name.endsWith(".gpg");

      if (!isValidType) {
        Log.error(`${file.name} is not a *.gpg file.`);
      } else {
        setUploadFile(file);
      }
      return false;
    },
    onRemove: () => {
      setProgress(0);
    },
  };

  useEffect(() => {
    if (!importing) {
      onCancel();
    }
  }, [importing]);

  useEffect(() => {
    if (!isOpenPopup) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        void onOk();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpenPopup, onOk]);

  if (isModalOpen && importing) {
    return <ConfImportResult
      isModalOpen={isModalOpen}
      setIsModalOpen={setIsModalOpen}
      password={password}
      isImporting={importing}
      setIsImporting={setImporting}
    />;
  }


  return (
    <>
      {
        isModalOpen && (
          <XmModal
            title="Import your OpenStorMon instance"
            open={isModalOpen}
            onOk={() => !isOpenPopup ? setIsOpenPopup(true) : null}
            onCancel={() => onCancel()}
            width={450}
            okText={progress === 100 && isImporting
              ? "Importing..."
              : isLoading
                ? "Uploading"
                : <span>
                  <Popconfirm
                    placement='top'
                    title={
                      <span
                        style={{
                          // textAlign: "center",
                          display: "block",
                        }}
                      >
                        Are you sure you want to import this configuration?
                        <br />
                        This will overwrite the current configuration.
                        <br />
                        Make sure you are on the correct instance.
                      </span>
                    }
                    open={isOpenPopup}
                    onConfirm={onOk}
                    onCancel={() => setIsOpenPopup(false)}
                    onOpenChange={handleOpenChange}
                    okText="Yes"
                    cancelText="No"
                  />
                  Upload & Apply
                </span>}
            okButtonProps={{ disabled: uploadFile === null, loading: isLoading }}
          >
            <Form
              form={form}
              fields={fields}
            >
              <Card >
                <Form.Item
                  label="Import File"
                  name="import_file"
                  style={{ margin: "0" }}
                  rules={[{ required: true, message: "Please select file to import!" }]}
                >
                  <Upload maxCount={1} {...propsUpload}>
                    <Button className='xm-vmware-container' icon={<UploadOutlined />} disabled={isLoading}>
                      Select File
                    </Button>
                  </Upload>
                  {progress > 0 && progress < 100 && (
                    <Progress
                      style={{
                        display: "block",
                        width: "150px",
                      }}
                      strokeColor='#3c6c84'
                      size='small'
                      status='active'
                      percent={progress}
                      width={150}
                    />
                  )}
                </Form.Item>
              </Card>
              <Card
                title="Decryption Settings"
              >
                <Form.Item
                  label="Decryption Password"
                  name="password"
                  style={{ margin: "0" }}
                  rules={[{ required: true, message: "Please input decryption password!" }]}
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

export default ConfImportForm;
