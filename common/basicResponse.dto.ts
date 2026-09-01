export class BasicResponseDTO {
  statusCode?: number;
  message?: string;
  error?: string;
  data?: any;

  constructor(statusCode?: number, message?: string, error?: string, data?: any) {
    this.statusCode = statusCode;
    this.message = message;
    this.error = error;
    this.data = data;
  }
}

export class ArrayResponseDTO extends BasicResponseDTO {
  data: string[];

  constructor(statusCode?: number, message?: string, error?: string, data: string[] = []) {
    super(statusCode, message, error, data);
    this.data = data;
  }
}

export class ArrayOfObjectResponseDTO extends BasicResponseDTO {
  data: any[];

  constructor(statusCode?: number, message?: string, error?: string, data: any[] = []) {
    super(statusCode, message, error, data);
    this.data = data;
  }
}

export class TextResponseDTO extends BasicResponseDTO {
  data: string;

  constructor(statusCode?: number, message?: string, error?: string, data: string = '') {
    super(statusCode, message, error, data);
    this.data = data;
  }
}