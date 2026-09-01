import { Card, Typography } from "antd"
import { FC } from "react"
import AdvancedForm from "./components/AdvancedForm"
import RunTasks from "./components/RunTasks"
const { Text } = Typography

const Advanced: FC = () => {
  return (
    <>
      <div style={{ width: 360 }}>
        <div style={{ width: "max-content", margin: "0px auto 4px auto" }}>
          <Text style={{ fontSize: 13 }}>Advanced Settings</Text>
        </div>
      </div>
      <Card style={{ width: 360, cursor: "initial" }}>
        <AdvancedForm />
      </Card>
      <Card title="Job Debugging" style={{marginTop: "1em"}}>
        <RunTasks />
      </Card>
    </>
  )
}

export default Advanced
