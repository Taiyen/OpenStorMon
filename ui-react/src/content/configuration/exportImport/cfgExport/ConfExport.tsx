import { Button, Space } from "antd";
import { useState } from "react";
import { XmHelp } from "src/component/help/XmHelp";
import ExportDescription from "./ExportDescription";
import ExportForm from "./ExportForm";

const ConfExport = () => {

  const [isModalVisible, setIsModalVisible] = useState(false);

  return (
    <div className='xm-single-page'>
      <ExportDescription />
      <Space>
        <Button onClick={() => setIsModalVisible(true)}>Export Configuration</Button>
        <XmHelp href='https://xormon.com/devices_export.php' />
      </Space>
      <ExportForm
        isModalOpen={isModalVisible}
        setIsModalOpen={setIsModalVisible}
      />
    </div>
  )
}

export default ConfExport