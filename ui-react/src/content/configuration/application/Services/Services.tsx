import { FC } from "react"
import AdvancedModal from "../Advanced/components/AdvancedModal"
import { ServicesTable } from "./components/ServicesTable"

const Services: FC = () => (
  <>
    <ServicesTable />
    <AdvancedModal />
  </>
)

export default Services
