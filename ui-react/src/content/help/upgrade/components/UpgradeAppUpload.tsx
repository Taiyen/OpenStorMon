import { UploadOutlined } from '@ant-design/icons';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { Button, Progress, Upload, UploadFile, UploadProps } from 'antd';
import { RcFile } from 'antd/es/upload';
import { AxiosError } from 'axios';
import { FC, useEffect, useState } from 'react';
import { Log } from 'src/service/log.service';
import { postApi } from 'src/util/apiCalls';
import { GLOB } from 'src/util/Glob';
import UpgradeReloadPage from './UpgradeReloadPage';

const UpgradeAppUpload: FC = () => {
  const [uploadFile, setUploadFile] = useState<UploadFile>(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [isUploadFinished, setIsUploadFinished] = useState(false);

  useEffect(() => {
    return () => {
      GLOB.isUpgrading = false;
    };
  }, []);

  const handleUpload = async () => {
    setUploading(true);

    const formData = new FormData();
    formData.append('file', uploadFile as RcFile);
    GLOB.isUpgrading = true;

    try {
      const response = await postApi('/api/configuration/v1/upgrade', formData, {
        onUploadProgress: (progressEvent) => {
          const progress = Math.round((progressEvent.loaded / progressEvent.total) * 100);
          setProgress(progress);
        },
      });
      const { message } = response.data;

      Log.success(`${message}`);

      setIsUploadFinished(true);
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
      Log.error(axiosError.response.data.message, axiosError);
      GLOB.isUpgrading = false;
    } finally {
      setUploading(false);
    }
  };

  const propsUpload: UploadProps = {
    onChange() {
      setProgress(0);
    },
    beforeUpload: (file) => {
      const isValidType = file.name.endsWith('.tar.gz') || file.name.endsWith('.tar');
      const containsDocker = file.name.toLowerCase().includes('docker');
      if (containsDocker) {
        Log.warn(
          `'${file.name}' contains 'docker' in the filename. Perhaps you are uploading a wrong file?`
        );
      }
      if (!isValidType) {
        Log.error(`${file.name} is not a *.tar or *.tar.gz file.`);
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
    <div className='xm-vmware-upload' data-testid="upgrade-file-upload">
      <Upload {...propsUpload} maxCount={1} listType='text'>
        <Button className='xm-vmware-container' icon={<UploadOutlined />} disabled={uploading}>
          Select File
        </Button>
      </Upload>
      {progress > 0 && progress < 100 && (
        <Progress
          style={{
            display: 'block',
            width: '150px',
          }}
          strokeColor='#3c6c84'
          size='small'
          status='active'
          percent={progress}
          width={150}
        />
      )}
      <Button
        className='xm-vmware-container xm-vmware-btn-upload'
        type='primary'
        onClick={handleUpload}
        disabled={uploadFile === null}
        loading={uploading}
      >
        {progress === 100 && uploading ? 'Loading...' : uploading ? 'Uploading' : 'Upload & Apply'}
      </Button>
      <UpgradeReloadPage
        isUploadFinished={isUploadFinished}
        setIsUploadFinished={setIsUploadFinished}
        url='/settings/help/about'
      />
    </div>
  );
};

export default UpgradeAppUpload;
