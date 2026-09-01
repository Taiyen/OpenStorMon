import { FC } from "react"
import { Label } from "src/data/Label"

const AlertingHWDscr: FC = () => {
  return (
    <div className='xm-alerting-hw-description'>
      <p>
        Alert is raised when any device status is changed to red color in the healthstatus page.
      </p>
      <p>{Label.SMTP_NOTE}</p>
    </div>
  )
}

export default AlertingHWDscr
