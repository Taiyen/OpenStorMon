import { BasicResponseDTO } from "./basicResponse.dto";

export class NewReportFile {
  report_id?: string;
  file_name: string;
}

export class UpdateReportFile extends NewReportFile {
  report_file_id: string;
}

export class SavedReportFile extends UpdateReportFile {
  report_id: string;
  created_at: Date;
}

export class GetReportFileResponseDTO extends BasicResponseDTO {
  data: SavedReportFile
}
