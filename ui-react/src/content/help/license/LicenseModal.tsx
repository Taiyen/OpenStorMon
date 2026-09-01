import { InboxOutlined } from '@ant-design/icons';
import type { UploadProps } from 'antd';
import { Modal, Upload } from 'antd';
import { AxiosError } from 'axios';
import { Dispatch, FC, SetStateAction } from 'react';
import { XmModal } from "src/component/modal/XmModal";
import { API_URL } from 'src/data/Api';
import { DataService } from 'src/service/data.service';
import { Log } from 'src/service/log.service';
import { postApi } from 'src/util/apiCalls';

const { Dragger } = Upload;

interface Props {
  isModalOpen: boolean;
  setIsModalOpen: Dispatch<SetStateAction<boolean>>;
  onLicenseUploaded?: () => void;
}

const LicenseModal: FC<Props> = ({ isModalOpen, setIsModalOpen, onLicenseUploaded }) => {
  const propsUpload: UploadProps = {
    name: 'file',
    accept: '.lic',
    maxCount: 1,
    customRequest: (options) => {
      const { onSuccess, file } = options;

      const fmData = new FormData();
      fmData.append('file', file);
      //try {
      postApi(API_URL.LICENSE, fmData).then(
        async (resp) => {
          await DataService.checkVersionReload();
          onSuccess('Ok');
          setIsModalOpen(false);
          onLicenseUploaded?.();
        },
        (reason: AxiosError) => Log.error('Failed to update license!', reason)
      );

      // } catch (err) {
      //   console.error('Error: ', err)
      //   //onError({ err })
      // }
    },
    beforeUpload: (file) => {
      const isLIC = file.name.endsWith('lic');
      if (!isLIC) {
        Log.error(`${file.name} is not a lic file`);
      }
      return isLIC || Upload.LIST_IGNORE;
    },
    onChange(info) {
      const { status } = info.file;
      if (status === 'done') {
        Log.success(`${info.file.name} license file uploaded successfully.`);
        //setIsLoading(true)
      } else if (status === 'removed') {
        //setIsLoading(false)
      } else if (status === 'error') {
        //Log.error(`${info.file.name} file upload failed.`)
      }
    },
    onDrop(e) {
      console.error('Dropped files', e.dataTransfer.files);
    },
    showUploadList: false,
  };

  return (
    <Modal
      title='Upload License File'
      open={isModalOpen}
      onCancel={() => setIsModalOpen(false)}
      footer={null}
      mask={XmModal.MASK_NOT_CLOSABLE}
    >
      <Dragger {...propsUpload}>
        <p className='ant-upload-drag-icon'>
          <InboxOutlined />
        </p>
        <p className='ant-upload-text'>Click or drag file to this area to upload</p>
        <p className='ant-upload-hint'>
          Support for single file or bulk upload. Uploading sensitive or classified information is
          strictly prohibited.
        </p>
      </Dragger>
    </Modal>
  );
};

export default LicenseModal;
