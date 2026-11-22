import { Device } from "@dto/storageGroups.dto";

import type { JSX } from "react";

export interface DataNode {
  title: string | JSX.Element;
  key: string;
  checked?: boolean;
  isLeaf?: boolean;
  hwType: string;
  itemId: string;
}

export interface FormData {
  name: string;
  desc: string;
  selected: Device[];
  group: { group_id: number, name: string; };
  group_folder_id?: string;
}