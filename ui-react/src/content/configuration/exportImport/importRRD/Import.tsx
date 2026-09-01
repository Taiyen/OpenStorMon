import { Space } from "antd";
import { FC, useState } from "react";
import { XmButton } from "src/component/button/XmButton";
import { XmHelp } from "src/component/help/XmHelp";
import { ImportDescription } from "./components/ImportDescription";
import { ImportForm } from "./components/ImportForm";
import "./import.less";


const Import: FC = () => {

  const [isModalVisible, setIsModalVisible] = useState<boolean>(false);

  return (
    <div className='xm-single-page'>
      <ImportDescription />
      <Space>
        <XmButton onClick={() => setIsModalVisible(true)}>Import Devices</XmButton>
        <XmHelp href='https://xormon.com/devices_export.php' />
      </Space>
      <ImportForm
        isModalOpen={isModalVisible}
        setIsModalOpen={setIsModalVisible}
      />
    </div>
  )
}

export default Import;