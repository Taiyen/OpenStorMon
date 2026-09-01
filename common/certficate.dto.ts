export class CertificateInfoDTO {
  crtFile: string;
  keyFile: string;
  expiresAt: string;
}

export class CertificateResponseDTO {
  statusCode: number;
  data: CertificateInfoDTO;
}