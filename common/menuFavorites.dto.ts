import { BasicResponseDTO } from "./basicResponse.dto";

export class MenuFavorites {
  url: string;
  user_id: number;
  label: string;
}

export class MenuFavoritesDTO {
  url: string;
  delete: boolean;
  label: string;
}

export class MenuFavoritesResponseDTO extends BasicResponseDTO {
  data: MenuFavorites[];
}

export class MenuFavoriteResponseDTO extends BasicResponseDTO {
  data: MenuFavorites;
}