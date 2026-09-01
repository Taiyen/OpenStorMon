import { BasicResponseDTO } from "./basicResponse.dto";
import { PlainReportItem } from "./reportItem.dto";

export class ReportTemplate {
  report_template_id: string;
  name: string;
  fields_to_fill: string[];
}

export class GetReportTemplatesResponseDTO extends BasicResponseDTO {
  data: ReportTemplate[]
}

export class generateReportFromTemplateRequestDTO {
  report_template_id: string;
  data?: any;
}

export class generateReportFromTemplateResponseDTO extends BasicResponseDTO {
  data: {
    default_label: string;
    report_items: PlainReportItem[];
  }
}
