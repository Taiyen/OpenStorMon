import { UploadOutlined } from "@ant-design/icons";
import { BasicResponseDTO } from "@dto/basicResponse.dto";
import { Button, Form, Space, Upload, UploadFile, UploadProps } from "antd";
import { RcFile } from "antd/es/upload";
import { AxiosError } from "axios";
import { FC, useState } from "react";
import { Log } from "src/service/log.service";
import { postApi } from "src/util/apiCalls";
import "./LdapCertUpload.less";

interface Props {
  getData: () => Promise<void>;
}

const LdapCertUpload: FC<Props> = (props) => {
  const { getData } = props;
  const [fileListCrt, setFileListCrt] = useState<UploadFile[]>([]);
  const [isLoadingDataGroup, setIsLoadingData] = useState(false);
  const isEmptyUpload = fileListCrt?.length;
  const propsUploadCrt: UploadProps = {
    name: "crt",
    fileList: fileListCrt,
    beforeUpload: (file) => {
      setFileListCrt((list) => [...list, file].slice(-1));
      return Upload.LIST_IGNORE;
    },
    onRemove(record) {
      setFileListCrt((list) => list.filter((el) => el.uid !== record.uid));
    },
  };

  const handleSubmit = async () => {
    const formData = new FormData();
    formData.append("file", fileListCrt[0] as RcFile);

    setIsLoadingData(true);
    try {
      const response = await postApi("/api/ldap/v2/certificates", formData);
      const { message } = response.data;
      Log.success(`${message}`);
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
    } finally {
      setFileListCrt([]);
      setIsLoadingData(false);
      await getData();
    }
  };

  return (
    <div className='xm-ldapcert-block-upload'>
      <h4 className='xm-ldapcert-upload-title'>Upload certificate:</h4>
      <Form>
        <Space align='start'>
          <Form.Item className='xm-ldapcert-block-buttons'>
            <Upload {...propsUploadCrt}>
              <Button className='xm-ldapcert-button'>
                Select LDAP CA crt
              </Button>
            </Upload>
          </Form.Item>
          <Form.Item className='xm-ldapcert-block-buttons'>
            <Button
              className='xm-ldapcert-button'
              icon={<UploadOutlined />}
              disabled={!isEmptyUpload}
              onClick={handleSubmit}
              loading={isLoadingDataGroup}
              type='primary'
            >
              Upload
            </Button>
          </Form.Item>
        </Space>
      </Form>
      <div className="xm-ldapcert-notice">
        Do not upload self-signed leaf server certificates as these will not work.<br />
        Instead upload issuer (intermediate CA) certificate.
      </div>
    </div>
  );
};

export default LdapCertUpload;
