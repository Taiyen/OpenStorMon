import { DeleteOutlined, EditOutlined } from "@ant-design/icons";
import { BasicResponseDTO } from "@dto/basicResponse.dto";
import { CustomTaskDTO } from "@dto/customTask.dto";
import { Button, Popconfirm } from "antd";
import { AxiosError, HttpStatusCode } from "axios";
import { FC, useState } from "react";
import { XmTableScope } from "src/component/table/XmTable";
import { Log } from "src/service/log.service";
import { GLOB } from "src/util/Glob";
import { deleteCustomTask } from "../../api/CustomTaskAPI";

function padTo2Digits(num: number) {
    return num.toString().padStart(2, '0');
}

function formatDate(date: Date) {
    if (!date) {
        return "";
    }
    return (
        [
            date.getFullYear(),
            padTo2Digits(date.getMonth() + 1),
            padTo2Digits(date.getDate()),
        ].join('-') +
        ' ' +
        [
            padTo2Digits(date.getHours()),
            padTo2Digits(date.getMinutes()),
            padTo2Digits(date.getSeconds()),
        ].join(':')
    );
}

interface Props {
    setCustomTaskInEdit: React.Dispatch<React.SetStateAction<CustomTaskDTO>>;
    setModalVisible: React.Dispatch<React.SetStateAction<boolean>>;
    setCustomTasks: React.Dispatch<React.SetStateAction<CustomTaskDTO[]>>;
    customTasks: CustomTaskDTO[];
}

export const CustomTaskTable: FC<Props> = (props) => {

    const { setCustomTaskInEdit, setModalVisible, setCustomTasks, customTasks } = props;

    const [tscope] = useState(() => new XmTableScope<CustomTaskDTO>());

    const handleEdit = (customTask: CustomTaskDTO) => {
        setCustomTaskInEdit(customTask);
        setModalVisible(true);
    };

    const handleDelete = async (id: string) => {
        try {
            const data = await deleteCustomTask(id);
            if (data.statusCode === HttpStatusCode.BadRequest) {
                console.error(data.message);
            } else {
                setCustomTasks((tasks) => tasks.filter((task) => task.custom_task_id !== id));
            }
        } catch (error) {
            const axiosError = error as AxiosError<BasicResponseDTO>;
            console.error(axiosError);
            Log.error(axiosError.response.data.message, axiosError);
        }
    };

    const { readonly } = GLOB.userInfo;

    // TODO refactor: use columns prop
    return (
        <tscope.XmTable dataSource={[...customTasks]}>
            <tscope.Col key='job_name' dataIndex='name' width="16em" minWidth="16em" title='Report Name' />
            <tscope.Col className="custom-width" key='custom_task_path' ellipsis={true} dataIndex='filePath' width="12em" minWidth="12em" title='File Path' />
            <tscope.Col
                key='mail_groups'
                dataIndex='_mailGroups'
                width="10em"
                minWidth="10em"
                title='Email Groups'
                render={(value, record) => (
                    <>
                        {record._mailGroups.map(mg => mg.label).join(", ")}
                    </>
                )}
            />
            <tscope.Col
                key='added_at'
                dataIndex='createdAt'
                width="11em"
                minWidth="11em"
                title='Created'
                render={(value, record) => (
                    <>
                        {formatDate(new Date(value))}
                    </>
                )}
            />
            <tscope.Col
                key='last_run'
                dataIndex='lastRunAt'
                width="11em"
                minWidth="11em"
                title='Last Run'
                render={(value, record) => (
                    <>
                        {value ? formatDate(new Date(value)) : ""}
                    </>
                )}
            />
            <tscope.Col
                key="actions"
                width="6em" minWidth="6em"
                render={(value, record) => (
                    <>
                        <Button
                            type="text"
                            className='hover-info'
                            icon={<EditOutlined />}
                            title="Edit email group"
                            disabled={readonly}
                            onClick={() => handleEdit(record)}
                        />
                        <Popconfirm
                            title={`Delete custom task ${record.name}?`}
                            disabled={readonly}
                            onConfirm={() => handleDelete(record.custom_task_id)}
                        >
                            <Button
                                type='text'
                                className='hover-danger'
                                disabled={readonly}
                                icon={<DeleteOutlined />}
                            />
                        </Popconfirm>
                    </>)}
            />
        </tscope.XmTable>
    );
};