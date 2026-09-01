import { Body, Controller, Get, Param, Post } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { CustomTablePublicService } from "./custom_table.public.service";
import { ClassKey } from "@xormon/common/constants/class.constants";
import { CustomTableDataElement } from "@xormon/common/elements/reportItem.elements";
import { CustomTableContentResponseDTO, CustomTableDataRequestDTO, CustomTablePublicDefinitionResponseDTO } from "@xormon/common/customTable.dto";

@ApiTags('PublicCustomTable')
@Controller('api/public/v1/custom-table')
export class CustomTablePublicController {
    constructor(private readonly customTableService: CustomTablePublicService) { }

    @Get('/:class/:hwType/:subsystem/definitions')
    async getCustomTableDefinitions(@Param('class') _class: ClassKey, @Param('hwType') hwType: string, @Param('subsystem') subsystem: string): Promise<CustomTablePublicDefinitionResponseDTO> {
        const definitions = this.customTableService.getCustomTableDefinitions(_class, hwType, subsystem);
        if (!definitions || Object.keys(definitions).length === 0) {
            return {
                statusCode: 404,
                message: 'Custom table definitions for specified class, hardware type, and subsystem not found',
                data: null
            };
        } else {
            return {
                statusCode: 200,
                data: definitions
            };
        }
    }

    @Post('/:class/:hwType/:subsystem/data')
    async getCustomTableData(@Param('class') _class: ClassKey, @Param('hwType') hwType: string, @Param('subsystem') subsystem: string, @Body() body: CustomTableDataRequestDTO): Promise<CustomTableContentResponseDTO> {
        const [jsonBody, tableDefinitions] = await this.customTableService.getCustomTableData(_class, hwType, subsystem, body.item_ids, body.table_definition);
        if (!tableDefinitions || !jsonBody || !('table_contents' in jsonBody)) {
            return {
                statusCode: 404,
                message: 'Custom table data not found',
                data: null
            };
        } else {
            return {
                statusCode: 200,
                data: {
                    table_contents: jsonBody.table_contents,
                }
            };
        }
    }
}