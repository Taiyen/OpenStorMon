import { WarningOutlined } from "@ant-design/icons";
import { ModalProps } from "antd";
import { XmModal } from "src/component/modal/XmModal";

import type { JSX } from "react";

interface Props extends ModalProps {
  onOkCallback: () => void;
  msg: JSX.Element;
}

const DeleteApiKeyModal = ({ onOkCallback, msg, ...rest }: Props) => {
  return (
    <XmModal {...rest} onOk={onOkCallback} closable={false}>
      <div className="delete-alert-title">
        <WarningOutlined className="delete-alert-icon" style={{ fontSize: "3.5em" }} />
        <div className="delete-alert-title-text">
          <div><b>DELETE</b></div>
          {msg}
        </div>
      </div>
    </XmModal>
  );
};

export default DeleteApiKeyModal;