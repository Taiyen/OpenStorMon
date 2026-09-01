import { BasicResponseDTO } from '@dto/basicResponse.dto'

export interface SMTPData {
  SMTP_HOST: string
  SMTP_PORT: string
  SMTP_ENCRYPTION: string
  SMTP_USER: string
  SMTP_PASS: string
}

export class SMTPDataResponseDTO extends BasicResponseDTO {
  data: SMTPData
}

export class EmailDataResponseDTO extends BasicResponseDTO {
  data: Email
}

export interface ModalEmail {
  isModalOpen: boolean
  handleOk: () => void
  handleCancel: () => void
}

export interface Email {
  mail: string
}
