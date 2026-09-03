import { UploadOutlined } from "@ant-design/icons";
import { BasicResponseDTO } from "@dto/basicResponse.dto";
import { DateUtil } from "@dto/util/DateUtil";
import { Button, Card, Form, Input, Typography, Upload, UploadFile, UploadProps } from "antd";
import { RcFile } from "antd/es/upload";
import { AxiosError } from "axios";
import { FC, useEffect, useState } from "react";
import { useAppGlobStore } from "src/appGlobalStore";
import { Log } from "src/service/log.service";
import { postApi } from "src/util/apiCalls";
import { GLOB } from "src/util/Glob";
import UpgradeReloadPage from "../../../help/upgrade/components/UpgradeReloadPage";
import "./UploadCert.less";
const { Text } = Typography;

const UploadCert: FC = () => {
  const info = useAppGlobStore(s => s.info);
  const cert = info?.backend?.cert;

  const [fileListCrt, setFileListCrt] = useState<UploadFile[]>([]);
  const [fileListKey, setFileListKey] = useState<UploadFile[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [isUploadFinished, setIsUploadFinished] = useState(false);

  const isUploadedAll = fileListCrt.length && fileListKey.length;

  const propsUploadCrt: UploadProps = {
    name: "crt",
    // accept: ".crt, .cert, .pem, .cer, .der",
    fileList: fileListCrt,
    beforeUpload: (file) => {
      setFileListCrt((list) => [...list, file].slice(-1));
      return Upload.LIST_IGNORE;
    },
    onRemove() {
      setFileListCrt([]);
    },
  };
  const propsUploadKey: UploadProps = {
    name: "key",
    // accept: ".key, .pem, .p12, .pfx",
    fileList: fileListKey,
    beforeUpload: (file) => {
      setFileListKey((list) => [...list, file].slice(-1));
      return Upload.LIST_IGNORE;
    },
    onRemove() {
      setFileListKey([]);
    },
  };

  const handleSubmit = async () => {
    setIsLoadingData(true);

    const formData = new FormData();
    formData.append("crt", fileListCrt[0] as RcFile);
    formData.append("key", fileListKey[0] as RcFile);

    try {
      const response = await postApi("/api/configuration/v1/certificate", formData);
      const { message } = response.data;
      Log.success(`${message}`);
      setIsUploadFinished(true);
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
    } finally {
      setFileListCrt([]);
      setFileListKey([]);
      setIsLoadingData(false);
    }
  };

  const [widthInput, setWidthInput] = useState(200);

  useEffect(() => {
    const widthCrt = cert?.crt?.length;
    const widthKey = cert?.key?.length;
    setWidthInput(widthCrt > widthKey ? widthCrt * 6 : widthKey * 6);
  }, [cert?.crt, cert?.key]);

  return (
    <Card className='xm-cert-card'>
      <div className='xm-cert-text_center'>
        <Text>You can use your own SSL certificate for the OpenStorMon web UI.</Text>
        <br />
        <Text>Upload private key and certificate in PEM format below.</Text>
        <br />
        <Text className={GLOB.isCertificateEnding() ? 'text-warning' : null}>Current certificate valid to: {DateUtil.getDateISO(cert?.validTo)}</Text>
      </div>
      <Form labelCol={{ span: 9 }}>
        <div className='xm-cert-block'>
          <div className='xm-cert-block-upload'>
            <Form.Item label='PEM crt file'>
              <Upload {...propsUploadCrt}>
                <Button className='xm-cert-form-button' icon={<UploadOutlined />}>
                  Click to Upload crt
                </Button>
              </Upload>
            </Form.Item>
          </div>
          <div className='xm-cert-block-input' style={{ width: `${widthInput}px` }}>
            {cert?.crt?.length && (
              <Form.Item>
                <Input value={cert?.crt} />
              </Form.Item>
            )}
          </div>
        </div>
        <div className='xm-cert-block'>
          <div className='xm-cert-block-upload'>
            <Form.Item label='PEM key file'>
              <Upload {...propsUploadKey}>
                <Button className='xm-cert-form-button' icon={<UploadOutlined />}>
                  Click to Upload key
                </Button>
              </Upload>
            </Form.Item>
          </div>
          <div className='xm-cert-block-input' style={{ width: `${widthInput}px` }}>
            {cert?.key?.length && (
              <Form.Item>
                <Input value={cert?.key} />
              </Form.Item>
            )}
          </div>
        </div>
        <Form.Item wrapperCol={{ span: 24 }} style={{ marginBottom: 0 }}>
          <div style={{ float: 'right', marginTop: 11 }}>
            <Button
              className='xm-cert-form-button'
              disabled={!isUploadedAll}
              onClick={handleSubmit}
              loading={isLoadingData}
              type='primary'
            >
              Upload & Apply
            </Button>
          </div>
        </Form.Item>
      </Form>
      <UpgradeReloadPage
        isUploadFinished={isUploadFinished}
        setIsUploadFinished={setIsUploadFinished}
        url='/dashboard'
        reloadTime={30}
      />
    </Card>
  );
};
export default UploadCert;
