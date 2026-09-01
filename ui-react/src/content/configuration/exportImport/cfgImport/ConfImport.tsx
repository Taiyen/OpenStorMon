import { Button, Space } from "antd";
import { useState } from "react";
import { XmHelp } from "src/component/help/XmHelp";
import ConfImportDescription from "./ConfImportDescription";
import ConfImportForm from "./ConfImportForm";

const ConfImport = () => {

  const [isModalVisible, setIsModalVisible] = useState(false);

  return (
    <div className='xm-single-page'>
      <ConfImportDescription />
      <Space>
        <Button onClick={() => setIsModalVisible(true)}>Import Configuration</Button>
        <XmHelp href='https://xormon.com/devices_export.php' />
      </Space>
      <ConfImportForm
        isModalOpen={isModalVisible}
        setIsModalOpen={setIsModalVisible}
      />
    </div>
  )
}

export default ConfImport