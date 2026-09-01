import { UploadOutlined } from "@ant-design/icons";
import { BasicResponseDTO } from "@dto/basicResponse.dto";
import { Button, Progress, Upload, UploadFile, UploadProps } from "antd";
import { RcFile } from "antd/es/upload";
import { AxiosError } from "axios";
import { FC, useState } from "react";
import { Log } from "src/service/log.service";
import { postApi } from "src/util/apiCalls";

interface Props {
  updIsSDK: () => Promise<void>;
}

const VMWareUpload: FC<Props> = (props) => {
  const { updIsSDK } = props;
  const [uploadFile, setUploadFile] = useState<UploadFile>(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);

  const handleUpload = async () => {
    setUploading(true);

    const formData = new FormData();
    formData.append("file", uploadFile as RcFile);

    try {
      const res = await postApi("/api/configuration/v1/vmware-sdk", formData, {
        onUploadProgress: (progressEvent) => {
          const progress = Math.round((progressEvent.loaded / progressEvent.total) * 100);
          setProgress(progress);
        },
      });
      Log.success(res.data.message);
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
    } finally {
      void updIsSDK();
      setUploading(false);
    }
  };

  const propsUpload: UploadProps = {
    onChange(info) {
      setProgress(0);
    },
    beforeUpload: (file) => {
      const isGZ = file.name.endsWith(".tar.gz");
      if (!isGZ) {
        Log.error(`${file.name} is not a *.tar.gz file`);
      } else {
        setUploadFile(file);
      }
      return false;
    },
    onRemove: () => {
      setProgress(0);
      setUploadFile(null);
    },
  };

  return (
    <div className='xm-vmware-upload'>
      <Upload {...propsUpload} accept='.gz' maxCount={1} listType='text'>
        <Button className='xm-vmware-btn-upload' icon={<UploadOutlined />} disabled={uploading}>
          Select File
        </Button>
      </Upload>
      {progress > 0 && (
        <Progress
          style={{
            display: "block",
            width: "111px",
          }}
          strokeColor='#3c6c84'
          size='small'
          status='active'
          percent={progress}
        />
      )}
      <Button
        className='xm-vmware-btn-upload'
        type='primary'
        onClick={handleUpload}
        disabled={!uploadFile}
        loading={uploading}
      >
        {uploading ? "Uploading" : "Upload SDK file"}
      </Button>
    </div>
  );
};

export default VMWareUpload;
