

export class MicroserviceJobIntervalDTO {
    microservice?: string;
    job?: string;
    interval: number;
    timeout?: number;
    concurrence?: number;
}