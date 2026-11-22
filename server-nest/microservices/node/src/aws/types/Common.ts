export interface TaskInfo {
  jwt: string;
  task: string;
  data: AwsBaseProps;
}

export interface AwsBaseProps {
  hostcfg_id: string;
  hostalias: string;
  microservice: string;
  debug: string;
  fetch: string;
  /** CloudWatch metric period in seconds (60 or 300), from the `Intervals` enum in hostcfgs/aws.data.ts. */
  interval: number;
  aws_access_key_id: string;
  aws_secret_access_key: string;
  regions: string[];
  available_regions?: string[];
}

export interface AwsCredentials {
  accessKeyId: string;
  secretAccessKey: string;
}
