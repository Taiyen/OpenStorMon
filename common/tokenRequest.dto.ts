export class TokenRequestDTO {
  username!: string;
  password!: string;
}

export class TokenRequestWithURLDTO extends TokenRequestDTO{
  url: string;
}

export class TokenRefreshRequestDTO {
  readonly token: string;
}
