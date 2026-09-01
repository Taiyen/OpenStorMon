export class SqlCommandsPayload {
  sqlCommands: string[];
  useTransaction?: boolean; // Optional field to indicate if the commands should be executed in a transaction
}
