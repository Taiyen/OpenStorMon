import { Progress } from 'antd';
import axios, { HttpStatusCode } from 'axios';
import { Dispatch, FC, SetStateAction, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { XmModal } from 'src/component/modal/XmModal';
import { API_URL } from 'src/data/Api';
import './UpgradeReloadPage.less';

const POLL_INTERVAL = 3000;

const RESTART_PROGRESS_CAP = 95;

const RESTART_PROGRESS_PACE = 40;

// restart length is unknown: an asymptotic curve keeps moving and stays below the cap
const getRestartPercent = (elapsed: number): number =>
  Math.round(RESTART_PROGRESS_CAP * (1 - Math.exp(-elapsed / RESTART_PROGRESS_PACE)));

interface Props {
  isUploadFinished: boolean;
  setIsUploadFinished: Dispatch<SetStateAction<boolean>>;
  url: string;
  reloadTime?: number;
  waitForRestart?: boolean;
}

const UpgradeReloadPage: FC<Props> = ({
  isUploadFinished,
  setIsUploadFinished,
  url,
  reloadTime = 60,
  waitForRestart,
}) => {
  const navigate = useNavigate();
  const [countdown, setCountdown] = useState(reloadTime);
  const [serverDown, setServerDown] = useState(false);

  useEffect(() => {
    if (!isUploadFinished) return;
    const controller = new AbortController();
    // own instance: the global interceptor logs out on the 401 a restarting backend may answer
    const pollClient = axios.create({ timeout: POLL_INTERVAL });
    let wentDown = false;
    let upPolls = 0;
    const reload = () => {
      navigate(url);
      window.location.reload();
      setIsUploadFinished(false);
    };
    const markDown = () => {
      wentDown = true;
      upPolls = 0;
      setServerDown(true);
    };
    const fallback = setTimeout(reload, reloadTime * 1000);
    const tick = setInterval(() => setCountdown(prev => Math.max(prev - 1, 0)), 1000);
    // the old process already serves the new version from disk, only a down-up cycle proves a restart
    const poll = waitForRestart ? setInterval(() => {
      pollClient.get(API_URL.UPGRADE_HISTORY, { signal: controller.signal, validateStatus: () => true })
        .then(({ status }) => {
          if (status >= HttpStatusCode.InternalServerError) return markDown();
          if (!wentDown) return;
          upPolls += 1;
          // production backends truncate sessions on startup, a 401 means the restart has finished
          if (status === HttpStatusCode.Unauthorized || upPolls >= 2) reload();
        })
        .catch(error => {
          if (!axios.isCancel(error)) markDown();
        });
    }, POLL_INTERVAL) : undefined;
    return () => {
      clearTimeout(fallback);
      clearInterval(tick);
      clearInterval(poll);
      controller.abort();
    };
  }, [isUploadFinished, navigate, url, reloadTime, waitForRestart, setIsUploadFinished]);

  const restartText = serverDown
    ? 'The server is starting, the page reloads as soon as it responds.'
    : 'Waiting for the server to stop.';
  const elapsed = reloadTime - countdown;
  const percent = waitForRestart ? getRestartPercent(elapsed) : Math.round(elapsed / reloadTime * 100);

  return (
    <XmModal
      open={isUploadFinished}
      footer={null}
      title={null}
      mask={XmModal.MASK_NOT_CLOSABLE}
      style={{ textAlign: 'center' }}
      // XmModal forces closable, so the close button is hidden here
      styles={{ close: { display: 'none' } }}
    >
      <h2>{waitForRestart ? 'XorMon is restarting' : `Web page will reload in ${countdown} seconds.`}</h2>
      <Progress
        percent={percent}
        status="active"
        strokeColor="var(--xm-color-secondary)"
        showInfo={false}
        classNames={{ track: 'xm-upgrade-reload-track' }}
      />
      <span>The update has been uploaded.</span>
      <br />
      <span role="status">{waitForRestart ? restartText : 'Please wait until the program is installed and the web page reloads.'}</span>
    </XmModal>
  );
};

export default UpgradeReloadPage;
