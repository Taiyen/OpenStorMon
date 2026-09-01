import { CustomTaskDTO } from "@dto/customTask.dto"
import { FC, useEffect, useState } from "react"
import { XmButton } from "src/component/button/XmButton"
import { getAllCustomTasks } from "../../api/CustomTaskAPI"
import "./CustomTask.less"
import { CustomTaskForm } from "./CustomTaskForm"
import { CustomTaskPaidDescription } from "./CustomTaskPaidDescription"
import { CustomTaskTable } from "./CustomTaskTable"

export const CustomTask: FC = () => {
    const [modalVisible, setModalVisible] = useState(false)
    const [customTaskInEdit, setCustomTaskInEdit] = useState<CustomTaskDTO>(null)
    const [customTasks, setCustomTasks] = useState<CustomTaskDTO[]>([])

    useEffect(() => {
        const getCustomTasks = async () => {
            try {
                const responseData = (await getAllCustomTasks()).data
                setCustomTasks(responseData)
            } catch (error) {
                console.error(error)
            }
        }
        void getCustomTasks()
    }, [])

    return (
        <>
            <div style={{ marginBottom: "0.7em" }}>
                <XmButton onClick={() => setModalVisible(true)}>New Custom Report</XmButton>
            </div>

            <CustomTaskTable
                setCustomTaskInEdit={setCustomTaskInEdit}
                setCustomTasks={setCustomTasks}
                setModalVisible={setModalVisible}
                customTasks={customTasks}
            />

            <CustomTaskForm
                isModalVisible={modalVisible}
                setCustomTaskInEdit={setCustomTaskInEdit}
                setCustomTasks={setCustomTasks}
                setModalVisible={setModalVisible}
                customTaskInEdit={customTaskInEdit}
            />
            <CustomTaskPaidDescription />
        </>
    )
}
