import { FC, useContext } from "react"
import { ApplicationContext } from "../../context/ApplicationContext"
import AdvancedForm from "./AdvancedForm"
import { XmModal } from "src/component/modal/XmModal";

const AdvancedModal: FC = () => {
  const { openAdvancedModal, setOpenAdvancedModal, microservice } = useContext(ApplicationContext)

  return (
    <XmModal
      title={microservice}
      width={356}
      open={openAdvancedModal}
      onCancel={() => setOpenAdvancedModal(false)}
      footer={false}
    >
      <AdvancedForm />
    </XmModal>
  )
}

export default AdvancedModal
