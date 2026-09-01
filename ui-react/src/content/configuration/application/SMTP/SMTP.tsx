import { FC } from "react"
import SMTPForm from "./components/SMTPForm"
import "./styles/SMTPstyles.less"

const SMTPoptions: FC = () => {
  return (
    <div className='xm-smtp-container'>
      <SMTPForm />
    </div>
  )
}
export default SMTPoptions
