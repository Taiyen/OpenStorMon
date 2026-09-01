import { OpenshiftProps } from "../../openshift/types/Common";

export interface TaskInfo {
  jwt: string;
  task: string;
  data: KubernetesProps | OpenshiftProps;
}

export interface KubernetesBaseProps {
  hostcfg_id: string;
  hostalias: string;
  microservice: string;
  debug: string;
  fetch: string;
  host: string;
  token: string;
  protocol: string;
  interval: number;
  skipContainer: boolean;
  performance: number;
  monitorAll: boolean;
}

export interface KubernetesProps extends KubernetesBaseProps {
  namespacesSelected: string[];
}
