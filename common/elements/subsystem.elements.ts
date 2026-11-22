export class SubsystemProperties {
    top?: boolean;
    customGroup?: boolean;
    alerting?: boolean;
    reporter?: boolean | {
        healthStatus?: boolean;
        configuration?: boolean;
        performance?: boolean;
        customTable?: boolean;
    };
    exporter?: boolean | {
        configuration?: boolean;
        performance?: boolean;
    };
    aliases?: boolean;
    tracker?: boolean;
    pingable?: boolean;
    performance?: boolean;
    configuration?: boolean;
    tags?: boolean;
    overview?: boolean;
    healthStatus?: boolean;
    customLinks?: boolean;
    topology?: boolean;
}