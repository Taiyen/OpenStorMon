import { BasicResponseDTO } from "./basicResponse.dto";

export class RecentlySearched {
  recent_search_id: string;
  user_id: string;
  search_query: string;
  updatedAt?: string;
}

export class AddRecentlySearchedDTO {
  user_id: string;
  search_query: string;
}

export class RecentlySearchedResponseDTO extends BasicResponseDTO {
  data: RecentlySearched[];
}
