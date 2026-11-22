import { BasicResponseDTO } from './basicResponse.dto';
import { Item } from './architecture.dto';

export type CustomLinkItem = Required<Pick<Item, 'item_id' | 'label' | 'hw_type' | 'class' | 'subsystem' | 'root_parent' | 'url' | 'root_parent_url'>>;

export class CustomLinkUpsertDTO {
  item_id?: string;
  hostcfg_id?: string;
  label?: string;
  url?: string;
  color?: string;
  newTab?: boolean;
}

export class CreateCustomLinkDTO extends CustomLinkUpsertDTO {
  declare item_id: string;
  declare label: string;
  declare url: string;
  declare color: string;
  declare newTab: boolean;
}

export class CreateCustomLinksDTO {
  declare links: CreateCustomLinkDTO[];
}

export class UpdateCustomLinkDTO extends CustomLinkUpsertDTO {
  declare id: string;
}

export interface ItemCustomLink {
  id: string;
  label: string;
  url: string;
  color: string;
  newTab: boolean;
  item: CustomLinkItem;
}

export interface CustomLinksSearchResult {
  id: string;
  label: string;
  url: string;
  color: string;
  newTab: boolean;
}

export interface ItemCustomLinksByItem extends CustomLinkItem {
  custom_links: Omit<ItemCustomLink, 'item'>[];
  show_custom_links_config: boolean;
}

export interface CustomLinkColor {
  id: string;
  color: string;
  description?: string | null;
}

export class CreateCustomLinkColorDTO {
  declare color: string;
  description?: string | null;
}

export class UpdateCustomLinkColorDTO {
  id?: string;
  declare color: string;
  description?: string | null;
}

export class CustomLinksResponseDTO extends BasicResponseDTO {
  declare data: ItemCustomLinksByItem[];
}

export class CustomLinksByItemResponseDTO extends BasicResponseDTO {
  declare data: ItemCustomLinksByItem;
}

export class CustomLinkResponseDTO extends BasicResponseDTO {
  declare data: ItemCustomLink;
}

export class CustomLinksFlatResponseDTO extends BasicResponseDTO {
  declare data: ItemCustomLink[];
}

export class CustomLinkColorsResponseDTO extends BasicResponseDTO {
  declare data: CustomLinkColor[];
}

export class CustomLinkColorResponseDTO extends BasicResponseDTO {
  declare data: CustomLinkColor | CustomLinkColor[];
}

export type CustomLinkSyncItem = {
  label: string;
  url: string;
  color: string;
  newTab?: boolean;
  item_id?: string;
};

export type CustomLinkSyncPayload = {
  hostcfg_id: string;
  links: CustomLinkSyncItem[];
};
