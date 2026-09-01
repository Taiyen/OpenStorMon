

import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBody } from '@nestjs/swagger';
import { Cmdb } from '../../menu/menu/Cmdb';
import { Request } from "express";
import { ClassKey } from "@xormon/common/constants/class.constants";
import { MetricsWrapper } from "../../metrics/MetricsWrapper";
import { CMDBTypesOrTablesDTO } from '@xormon/common/cmdb.dto';
import { BasicResponseDTO } from "@xormon/common/basicResponse.dto";
import { TableBox } from "../../../common/pageResponse.dto";
import { MenuHandler } from "../../menu/MenuHandler";

@ApiTags('PublicCMDB')
@Controller('api/public/v1/cmdb')
export class CmdbPublicController {

  private readonly baseClasses: string[] = [ClassKey.STORAGE, ClassKey.SAN, ClassKey.LAN, ClassKey.TAPE];
  constructor(
  ) { }



  @Get('/types')
  async getCmdbTypes(@Req() request: Request): Promise<CMDBTypesOrTablesDTO> {

    const types: string[] = [...this.baseClasses];

    for (const classKey of Object.values(ClassKey)) {
      if (!this.baseClasses.includes(classKey as ClassKey)) {
        const def = MetricsWrapper.getClassDefinition(classKey as ClassKey);
        console.log("def", def);

        for (const hw_type in def) {
          types.push(classKey + "_" + hw_type);
        }
      }
    }

    return {
      statusCode: HttpStatus.OK,
      data: types,
    };
  }

  @Get('/tables/:type')
  async getCmdbTables(@Req() request: Request, @Param('type') type: string): Promise<CMDBTypesOrTablesDTO> {
    const [className, hw_type] = type.includes("_") ? type.split("_") : [type, undefined];

    const tables = await Cmdb.getTabs(request, className, hw_type);
    const tableNames = tables.map(t => t.title);

    if (tableNames.length === 0) {
      return {
        statusCode: HttpStatus.NOT_FOUND,
        data: null,
        message: 'No configuration tables found for the specified type',
      };
    }

    return {
      statusCode: HttpStatus.OK,
      data: tableNames,
    };
  }

  @Get('/table/:type/:table')
  async getCmdbTable(@Req() request: Request, @Param('type') type: string, @Param('table') table: string, @Query('separator') separator: string = ';'): Promise<BasicResponseDTO> {
    const [className, hw_type] = type.includes("_") ? type.split("_") : [type, undefined];
    const tabs = await Cmdb.getTabs(request, className, hw_type);

    const matchedTab = tabs.find(t => t.title.toLowerCase() === table.toLowerCase());
    if (!matchedTab) {
      return {
        statusCode: HttpStatus.NOT_FOUND,
        message: 'Configuration table not found',
      };
    }

    if (matchedTab.lazyContent?.length) {
      if (className === "storage") {
        const tab = await (new MenuHandler("storage", request).getTab("configuration", "", table.toLowerCase()));
        matchedTab.content = tab.content;
      } else {
        const subsys = matchedTab.lazyContent.split('/tab/')[1].split('?')[0];
        const tab = await Cmdb.getTab(request, className, hw_type, subsys.toLowerCase());
        matchedTab.content = tab.content;
      }
    }

    if (matchedTab?.content?.length === 0) {
      return {
        statusCode: HttpStatus.NOT_FOUND,
        message: 'Configuration table is empty',
      };
    }

    const tabTable = matchedTab.content[0] as TableBox;

    let csv = '';
    csv += tabTable.header.map(h => `${h.value}`).join(separator) + "\n";
    for (const row of tabTable.rows) {
      const rowValues = row.map(cell => {
        if (cell.value[0] === "link") {
          return `${cell.url}`;
        }
        const cellValue = cell.value[0] !== null && cell.value[0] !== undefined ? cell.value[0].toString().trim() : '';
        return `${cellValue}`;
      });
      csv += rowValues.join(separator) + "\n";
    }

    return {
      statusCode: HttpStatus.OK,
      data: csv
    };
  }

}
