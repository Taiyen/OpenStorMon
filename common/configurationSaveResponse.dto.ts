export class  ConfigurationSaveResponseDTO {
  success: boolean;
  statusCode: number;
  error?: string;

  constructor(success: boolean, statusCode: number, error?: string) {
    this.success = success;
    this.statusCode = statusCode;
    this.error = error;
  }
}
