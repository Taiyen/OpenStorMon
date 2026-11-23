export class PublicItemCandidate {
  item_id: string;
  label: string;
  class: string | null;
  hw_type: string | null;
  subsystem: string | null;
  parent: string | null;
  /** Display names and UI page, as every public object row carries them (see PublicObjectDisplayDTO). */
  class_label?: string | null;
  hw_type_label?: string | null;
  subsystem_label?: string | null;
  ui_path?: string | null;
}
