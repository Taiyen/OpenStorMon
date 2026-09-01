import { KubernetesBaseProps } from "../../kubernetes/types/Common";

export interface OpenshiftProps extends KubernetesBaseProps {
  projectsSelected: string[];
  prometheusHost?: string;
  prometheusProtocol?: number;
}
