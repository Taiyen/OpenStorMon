import { Body, Controller, HttpStatus, Post,} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ConfigurationService } from './configuration.service';
import { HeatmapItem } from '@xormon/service/metrics/Classes';
import { Top } from '@entity/top.entity';
import { Heatmap } from '@entity/heatmap.entity';
import { CustomLinkSyncPayload } from '@dto/customLinks.dto';

@ApiTags('Proxy')
@ApiBearerAuth()
@Controller('api/proxy')
export class ProxyController {
  constructor(
    private readonly configurationService: ConfigurationService,
  ) { }


  @Post("v1/heatmap")
  async postHeatmaps(@Body() heatmapItems: Heatmap[]){

    const saved = await this.configurationService.addHeatmap(heatmapItems);
    console.log("Saved heatmaps for " + heatmapItems.length + " items");
    return {
      statusCode: HttpStatus.OK,
      message: 'Heatmaps saved successfully',
    };
  }

  @Post("v1/top")
  async postTops(@Body() topItems: Top[]){
    const saved = await this.configurationService.addTop(topItems);
    console.log("Saved tops for " + topItems.length + " items");
    return {
      statusCode: HttpStatus.OK,
      message: 'Heatmaps saved successfully',
    };
  }

  @Post("v1/custom-links")
  async postCustomLinks(@Body() body: CustomLinkSyncPayload){
    await this.configurationService.replaceCustomLinksForHostcfg(body.hostcfg_id, body.links);
    return {
      statusCode: HttpStatus.OK,
      message: 'Custom links saved successfully',
    };
  }
}
