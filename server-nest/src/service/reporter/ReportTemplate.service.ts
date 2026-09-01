import { Injectable, NotImplementedException } from "@nestjs/common";
import { REPORT_ITEM_FORMAT, REPORT_ITEM_TYPE } from "@xormon/common/constants/reportItem.constants";
import { TextStyle } from "@xormon/common/elements/reportItem.elements";
import { PlainReportItem } from "@xormon/common/reportItem.dto";
import { ReportTemplate } from "@xormon/common/reportTemplate.dto";

@Injectable()
export class ReportTemplateService {

    private static OverviewReportTemplate: ReportTemplate = {
        report_template_id: 'aaaaaaaa-0001-0001-0001-000000000001',
        name: 'Overview',
        fields_to_fill: [
            'class',
            'hw_type',
            'subsystem',
            'item_ids_or_regex',
            'range',
        ],
    }

    private static SomeFutureReportTemplate: ReportTemplate = {
        report_template_id: 'aaaaaaaa-0001-0001-0001-000000000999',
        name: 'Some future report template (not implemented now)',
        fields_to_fill: [
            'class',
            'hw_type',
            'subsystem',
            'item_ids_or_regex',
            'range',
        ],
    }

    private static reportTemplates = [
        ReportTemplateService.OverviewReportTemplate,
        ReportTemplateService.SomeFutureReportTemplate,
    ];

    async getReportTemplates(): Promise<ReportTemplate[]> {
        return ReportTemplateService.reportTemplates;
    }

    async getReportTemplateById(reportTemplateId: string): Promise<ReportTemplate> {
        return ReportTemplateService.reportTemplates.find(reportTemplate => reportTemplate.report_template_id === reportTemplateId);
    }

    /**
     *
     * @param any
     * @param reportTemplate
     * @returns string if any Error is found, null otherwise
     */
    checkData(data: any, reportTemplate: ReportTemplate): string | null {
        if (reportTemplate.report_template_id !== ReportTemplateService.OverviewReportTemplate.report_template_id) {
            //TODO: Implement.
            //Note: Only Overview report template has been implemented so far.
            //Below code of this method expect that the report template in question is Overview.
            //If any new Reports templates are being added, this code should be reviewed.
            throw new NotImplementedException(`checkData() for report template "${reportTemplate.name}" with id "${reportTemplate.report_template_id} has not been implemented yet.`);
        }
        if (!data) {
            return `Missing parameter "data" required for template "${reportTemplate.name}"`;
        }
        if (typeof data !== 'object') {
            return `Wrong format of parameter "data" (should be object)`;
        }
        for (const fieldToFill of reportTemplate.fields_to_fill) {
            if (fieldToFill === 'item_ids_or_regex') {
                if ('item_ids' in data && Array.isArray(data.item_ids) && data.item_ids.length) {
                    continue;
                }
                if ('regex' in data && Array.isArray(data.regex) && data.regex.length) {
                    continue;
                }
                return `Wrong content of parameter "data": at least one of "item_ids" and "regex" should be a non-empty array`;
            }
            if (fieldToFill in data && data[fieldToFill]) {
                continue;
            }
            return `Wrong content of parameter "data": field "${fieldToFill}" is required`;
        }
        return null; //No error in data found
    }

    async makeDefaultReportLabel(reportTemplate: ReportTemplate, data: any): Promise<string> {
        if (reportTemplate.report_template_id !== ReportTemplateService.OverviewReportTemplate.report_template_id) {
            //TODO: Implement.
            //Note: Only Overview report template has been implemented so far.
            //Below code of this method expect that the report template in question is Overview.
            //If any new Reports templates are being added, this code should be reviewed.
            throw new NotImplementedException(`checkData() for report template "${reportTemplate.name}" with id "${reportTemplate.report_template_id} has not been implemented yet.`);
        }
        return reportTemplate.name;
    }

    async makeReportItems(reportTemplate: ReportTemplate, data: any): Promise<PlainReportItem[]> {
        if (reportTemplate.report_template_id !== ReportTemplateService.OverviewReportTemplate.report_template_id) {
            //TODO: Implement.
            //Note: Only Overview report template has been implemented so far.
            //Below code of this method expect that the report template in question is Overview.
            //If any new Reports templates are being added, this code should be reviewed.
            throw new NotImplementedException(`checkData() for report template "${reportTemplate.name}" with id "${reportTemplate.report_template_id} has not been implemented yet.`);
        }
        const start = {
            format: REPORT_ITEM_FORMAT.text,
            type: REPORT_ITEM_TYPE.text,
            data: {
                text: `Start of template items from template: ${reportTemplate.name}`,
                style: "h2" as TextStyle,
            },
        };
        const end = {
            format: REPORT_ITEM_FORMAT.text,
            type: REPORT_ITEM_TYPE.text,
            data: {
                text: `End of template items from template: ${reportTemplate.name}`,
                style: 'h3' as TextStyle,
            },
        };
        const healthStatus = {
            format: REPORT_ITEM_FORMAT.table,
            type: REPORT_ITEM_TYPE.health_status,
            data: data,
        };
        delete healthStatus.data.range;

        return [
            start,
            healthStatus,
            end,
        ];
    }
}
