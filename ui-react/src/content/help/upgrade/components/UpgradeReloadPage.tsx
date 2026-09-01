import { Modal } from "antd";
import { Dispatch, FC, SetStateAction, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

interface Props {
  isUploadFinished: boolean;
  setIsUploadFinished: Dispatch<SetStateAction<boolean>>;
  url: string;
  reloadTime?: number;
}

const UpgradeReloadPage: FC<Props> = ({
  isUploadFinished,
  setIsUploadFinished,
  url,
  reloadTime = 60,
}) => {
  const navigate = useNavigate();
  const [countdown, setCountdown] = useState(reloadTime);
  const timeout = useRef<ReturnType<typeof setTimeout>>();

  // useEffect(() => {
  //   return () => {
  //     if (!GLOB.authService.isLoggedIn() && timeout.current) {
  //       clearTimeout(timeout.current);
  //     }
  //   };
  // }, [])

  useEffect(() => {
    if (isUploadFinished) {
      timerReload();
    }
  }, [isUploadFinished]);

  const timerReload = () => {
    const refreshPage = () => {
      timeout.current = setTimeout(() => {
        navigate(url);
        window.location.reload();
        setIsUploadFinished(false);
      }, +(reloadTime + "000"));
    };

    const timer = setInterval(() => {
      setCountdown((prevCountdown) => prevCountdown - 1);
    }, 1000);

    refreshPage();
    return () => {
      clearInterval(timer);
    };
  };

  return (
    <Modal
      open={isUploadFinished}
      footer={null}
      title={null}
      closable={false}
      style={{ textAlign: "center" }}
    >
      <h2>{`Web page will reload in ${countdown} seconds.`}</h2>
      <span>The update has been uploaded.</span>
      <br />
      <span>Please wait until the program is installed and the web page reloads.</span>
    </Modal>
  );
};

export default UpgradeReloadPage;
