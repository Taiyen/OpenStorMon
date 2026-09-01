import { BasicResponseDTO } from "./basicResponse.dto";

export class LoginRequestDTO {
  username!: string;
  password!: string;
}

export class LoginResponseDTO extends BasicResponseDTO {
  data: {
    showReleaseNote: boolean;
  }
}