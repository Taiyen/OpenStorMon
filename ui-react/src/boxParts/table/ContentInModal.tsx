import { InfoCircleOutlined } from "@ant-design/icons";
import { Box } from "@dto/pageResponse.dto";
import { Modal } from "antd";
import { useState } from "react";
import BoxPage from "src/content/basePage/BoxPage";
import { FormatResult } from "./BoxTable";

interface Props {
  title: string;
  text: FormatResult;
  box: Box[];
}

const ContentInModal = ({ title, text, box }: Props) => {
  const [isOpen, setIsOpen] = useState(false);
  const toggleIsOpen = (value: boolean) => () => setIsOpen(value);

  return (
    <div className={`xm-icon-modal-wrapper ${text ? 'xm-inline' : ''}`}>
      {text}
      <InfoCircleOutlined className="xm-icon-modal-btn" onClick={toggleIsOpen(true)} />
      <Modal title={title} open={isOpen} onCancel={toggleIsOpen(false)} footer={null}>
        <BoxPage tab={{ title, content: box }} renderBreadcrumb={false} />
      </Modal>
    </div>
  );
}

export default ContentInModal;