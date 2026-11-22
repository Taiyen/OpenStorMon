import { ArrowRightOutlined, ExportOutlined, UploadOutlined } from '@ant-design/icons';
import { Progress, Steps, StepsProps, Typography, Upload, UploadFile, UploadProps } from 'antd';
import { FC, ReactNode, useEffect, useState } from 'react';
import { useAppGlobStore } from 'src/appGlobalStore';
import { XmButton } from 'src/component/button/XmButton';
import XmFileDropZone from 'src/component/fileDropZone/XmFileDropZone';
import { Log } from 'src/service/log.service';
import { postApi } from 'src/util/apiCalls';
import { getErrorMessage } from 'src/util/axiosError';
import { GLOB } from 'src/util/Glob';
import UpgradeReloadPage from './UpgradeReloadPage';

const UPGRADE_EXTENSIONS = ['.tar.gz', '.tar'];

const RESTART_TIMEOUT = 180;

// antd paints Progress with colorInfo, which the themes do not map
const PROGRESS_COLOR = 'var(--xm-color-secondary)';

type Phase = 'idle' | 'uploading' | 'installing' | 'failed' | 'done';

interface Transfer {
  loaded: number;
  total: number;
}

const isBusy = (phase: Phase): boolean => phase === 'uploading' || phase === 'installing';

const isUpgradeArchive =(file: File): boolean => UPGRADE_EXTENSIONS.some(ext => file.name.toLowerCase().endsWith(ext));

const toMB = (bytes: number): string => (bytes / 1024 / 1024).toFixed(1);

const PACKAGE_VERSION = /xormon-ng-(\d+(?:\.\d+)+)/i;

const getPackageVersion = (fileName: string): string | undefined => PACKAGE_VERSION.exec(fileName)?.[1];

const compareVersions = (a: string, b: string): number => {
  const aParts = a.split('.').map(part => parseInt(part, 10));
  const bParts = b.split('.').map(part => parseInt(part, 10));
  const length = Math.max(aParts.length, bParts.length);
  for (let i = 0; i < length; i++) {
    const diff = (aParts[i] || 0) - (bParts[i] || 0);
    if (diff) return diff;
  }
  return 0;
};

const UpgradeAppUpload: FC<{ children?: ReactNode }> = ({ children }) => {
  const version = useAppGlobStore(s => s.info.backend?.version);
  const subjectId = useAppGlobStore(s => s.info.backend?.premium?.subjectId);
  const [uploadFile, setUploadFile] = useState<File>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [transfer, setTransfer] = useState<Transfer>({ loaded: 0, total: 0 });
  const [errorText, setErrorText] = useState('');
  const [isUploadFinished, setIsUploadFinished] = useState(false);

  useEffect(() => {
    return () => {
      GLOB.isUpgrading = false;
    };
  }, []);

  const uploading = isBusy(phase);
  const progress = transfer.total ? Math.round(transfer.loaded / transfer.total * 100) : 0;
  const packageVersion = uploadFile && getPackageVersion(uploadFile.name);
  const downloadLink = subjectId && subjectId !== '0'
    ? `https://xormon.com/download_reg_customer.php?id=${subjectId}`
    : 'https://xormon.com/download.php';

  const selectFile = (file: File) => {
    if (file.name.toLowerCase().includes('docker')) {
      Log.warn(`'${file.name}' contains 'docker' in the filename. Perhaps you are uploading a wrong file?`);
    }
    setPhase('idle');
    setTransfer({ loaded: 0, total: 0 });
    setUploadFile(file);
  };

  const handleUpload = async () => {
    setPhase('uploading');
    setErrorText('');
    const formData = new FormData();
    formData.append('file', uploadFile);
    GLOB.isUpgrading = true;
    try {
      const response = await postApi('/api/configuration/v1/upgrade', formData, {
        onUploadProgress: ({ loaded, total = 0 }) => {
          setTransfer({ loaded, total });
          if (total && loaded >= total) setPhase('installing');
        },
      });
      Log.success(response.data.message);
      setPhase('done');
      setIsUploadFinished(true);
    } catch (error) {
      setErrorText(getErrorMessage(error));
      setPhase('failed');
      GLOB.isUpgrading = false;
    }
  };

  const fileList: UploadFile[] = uploadFile ? [{ uid: 'upgrade-file', name: uploadFile.name, size: uploadFile.size }] : [];

  const propsUpload: UploadProps = {
    beforeUpload: (file) => {
      if (!isUpgradeArchive(file)) {
        Log.error(`${file.name} is not a *.tar or *.tar.gz file.`);
        return Upload.LIST_IGNORE;
      }
      selectFile(file);
      return false;
    },
    onRemove: () => {
      setPhase('idle');
      setTransfer({ loaded: 0, total: 0 });
      setUploadFile(null);
    },
  };

  const stepsStatus: StepsProps['status'] = phase === 'done' ? 'finish' : 'process';

  const items: StepsProps['items'] = [
    {
      title: 'Download the package',
      content: (
        <>
          <a href={downloadLink} target="_blank">Latest version <ExportOutlined /></a>
          <div><Typography.Text type="secondary">xormon-ng-X.Y.Z.tar.gz, or the unpacked .tar</Typography.Text></div>
        </>
      ),
    },
    {
      title: 'Select the package',
      content: (
        <>
          <div className="xm-upgrade-select" data-testid="upgrade-file-upload">
            <Upload {...propsUpload} fileList={fileList} maxCount={1} listType="text" disabled={uploading}>
              <XmButton icon={<UploadOutlined />} disabled={uploading}>
                Select File
              </XmButton>
            </Upload>
          </div>
          {packageVersion && version && (
            <div>
              <Typography.Text>{version} <ArrowRightOutlined /> <strong>{packageVersion}</strong></Typography.Text>
              {compareVersions(packageVersion, version) <= 0 && (
                <div><Typography.Text type="warning">Not newer than the installed version, the upgrade may be refused.</Typography.Text></div>
              )}
            </div>
          )}
          <Typography.Text type="secondary">Or drop the file anywhere on this page.</Typography.Text>
        </>
      ),
    },
    {
      title: 'Upload and apply',
      content: (
        <>
          <XmButton
            type="primary"
            onClick={handleUpload}
            disabled={uploadFile === null}
            loading={uploading}
          >
            {phase === 'installing' ? 'Loading...' : uploading ? 'Uploading' : 'Upload & Apply'}
          </XmButton>
          <UploadStatus phase={phase} progress={progress} transfer={transfer} errorText={errorText} />
        </>
      ),
    },
  ];

  return (
    <XmFileDropZone
      extensions={UPGRADE_EXTENSIONS}
      onFile={selectFile}
      disabled={uploading}
      title="Drop the upgrade package here"
      hint="*.tar or *.tar.gz, the upgrade starts with Upload & Apply"
    >
      {children}
      <Steps
        className="xm-upgrade-steps"
        orientation="vertical"
        current={uploadFile ? 2 : 1}
        status={stepsStatus}
        items={items}
      />
      <UpgradeReloadPage
        isUploadFinished={isUploadFinished}
        setIsUploadFinished={setIsUploadFinished}
        url="/settings/help/about"
        reloadTime={RESTART_TIMEOUT}
        waitForRestart
      />
    </XmFileDropZone>
  );
};

interface UploadStatusProps {
  phase: Phase;
  progress: number;
  transfer: Transfer;
  errorText: string;
}

const UploadStatus: FC<UploadStatusProps> = ({ phase, progress, transfer, errorText }) => {
  if (phase === 'idle') return null;
  const failed = phase === 'failed';
  const busy = isBusy(phase);
  return (
    <div className="xm-upgrade-status" role="status" aria-live="polite">
      <Progress
        percent={phase === 'uploading' || failed ? progress : 100}
        status={busy ? 'active' : 'normal'}
        strokeColor={failed ? 'var(--xm-color-error)' : PROGRESS_COLOR}
        showInfo={false}
        classNames={{ track: 'xm-upgrade-status-track' }}
      />
      {phase === 'uploading' && (
        <Typography.Text type="secondary">
          Uploading {progress}% · {toMB(transfer.loaded)}{transfer.total ? ` of ${toMB(transfer.total)}` : ''} MB
        </Typography.Text>
      )}
      {phase === 'installing' && (
        <Typography.Text type="secondary" className="xm-upgrade-status-nowrap">
          Installing, it may take minutes. Keep this page open.
        </Typography.Text>
      )}
      {failed && <Typography.Text className="xm-upgrade-status-error">{errorText}</Typography.Text>}
      {phase === 'done' && <Typography.Text>Installed, the application is restarting.</Typography.Text>}
    </div>
  );
};

export default UpgradeAppUpload;
