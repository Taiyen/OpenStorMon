import { TaskTypes } from "@const/taskQueue.constants";
import { BasicResponseDTO } from "@dto/basicResponse.dto";
import { Button } from "antd";
import axios from "axios";
import { useState } from "react";
import { useAbortController } from "src/hook/useAbortController";
import { Log } from "src/service/log.service";
import { getApi } from "src/util/apiCalls";

async function runTasks(task: string) {
    try {
        const response = await axios.get("/api/configuration/v1/task/queue/" + task);
        Log.success("Task " + task + " has been added to queue. Waith for completion.");
    }
    catch (error) {
        Log.error("Failed to start task " + task, error);
    }
}

//TODO: change display to table with last run and so on
const RunTasks = () => {

    const [timeouted, setTimeouted] = useState(false);
    const { signal } = useAbortController();

    async function runTasks(task: string) {
        try {
            const response = await getApi<BasicResponseDTO>("/api/configuration/v1/task/queue/" + task, signal);
            if (response.status !== 200) {
                Log.error("Failed to start task " + task, response);
                return;
            }
            Log.success("Task " + task + " has been added to queue. Waith for completion.");
            setTimeouted(true);
            setTimeout(() => { setTimeouted(false); }, 10000);
        }
        catch (error) {
            if (axios.isCancel(error)) return;
            Log.error("Failed to start task " + task, error);
        }
    }

    return (
        <div style={{ display: "flex", gap: "8px" }}>
            <Button disabled={timeouted} onClick={() => runTasks(TaskTypes.TOP)}>Reload Top</Button>
            <Button disabled={timeouted} onClick={() => runTasks(TaskTypes.HEATMAP_STOR)}>Reload Storage Heatmap</Button>
            <Button disabled={timeouted} onClick={() => runTasks(TaskTypes.HEATMAP_CAPACITY)}>Reload Capacity Heatmap</Button>
            <Button disabled={timeouted} onClick={() => runTasks(TaskTypes.HEATMAP_VIRTUALIZATION)}>Reload Computed Heatmap</Button>
            <Button disabled={timeouted} onClick={() => runTasks(TaskTypes.HEATMAP_LAN)}>Reload LAN Heatmap</Button>
            <Button disabled={timeouted} onClick={() => runTasks(TaskTypes.HEATMAP_SAN)}>Reload SAN Heatmap</Button>
        </div>
    );
};

export default RunTasks;