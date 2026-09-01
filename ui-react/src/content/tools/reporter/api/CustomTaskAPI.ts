import { BasicResponseDTO } from "@dto/basicResponse.dto";
import { CustomTaskDTO, CustomTaskResponseDTO, SingleCustomTaskResponseDTO } from "@dto/customTask.dto";
import axios from "axios";
import { postApi } from "src/util/apiCalls";
import { CUSTOM_TASK_API } from "../interface/constants";

export async function postCustomTaskFile(data: unknown): Promise<SingleCustomTaskResponseDTO> {
    try {
        const response = await postApi<SingleCustomTaskResponseDTO>(CUSTOM_TASK_API.URL, data);
        return response.data;
    } catch (error) {
        console.error(error);
        throw error;
    }
}

export async function editCustomTask(data: CustomTaskDTO): Promise<SingleCustomTaskResponseDTO> {
    try {
        const response = await axios.put<SingleCustomTaskResponseDTO>(CUSTOM_TASK_API.URL, data);
        return response.data;
    } catch (error) {
        console.error(error);
        throw error;
    }
}

export async function getAllCustomTasks() {
    try {
        const response = await axios.get<CustomTaskResponseDTO>(CUSTOM_TASK_API.URL);
        return response.data;
    } catch (error) {
        console.error(error);
        throw error;
    }
}

export async function deleteCustomTask(id: string): Promise<BasicResponseDTO> {
    try {
        const response = await axios.delete(CUSTOM_TASK_API.URL + "/" + id);
        return response.data;
    } catch (error) {
        console.error(error);
        throw error;
    }
}