import { Body, Controller, Delete, Get, HttpException, HttpStatus, Param, Post, Put, Req, UseGuards } from '@nestjs/common';
import { StorageManagerGuard } from '@xormon/guard/storageManager.guard';
import { ApiBearerAuth, ApiBody, ApiTags } from '@nestjs/swagger';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { Device, DevicesResponseDTO, HeatmapTierItem, Pool, Tier, TierBase, TierResponseDTO, TiersResponseDTO } from '@dto/heatmap.dto';
import { HeatmapService } from './heatmap.service';
import { Audit } from '@xormon/service/configuration/Audit';
import { auditEventId } from '@entity/auditEvent.entity';
import { request } from 'http';
import { User } from '../users/User';
import { diffObjects } from 'common/util/util';

@ApiTags('Heatmap')
@ApiBearerAuth()
@Controller('api/heatmap')
@UseGuards(StorageManagerGuard)
export class HeatmapController {
  constructor(private readonly heatmapService: HeatmapService) {}

  @Get('v1/tiers')
  async tiers(): Promise<TiersResponseDTO> {
    let tiers: Tier[] = [];
    const heatmapTiers = await this.heatmapService.getHeatmapTiers();
    for (const heatmapTier of heatmapTiers) {
      tiers.push(heatmapTier);
    }

    return {
      statusCode: HttpStatus.OK,
      data: tiers,
    };
  }

  @Get('v1/tiers/:heatmap_tier_id')
  async tier(@Param('heatmap_tier_id') heatmap_tier_id: string): Promise<TierResponseDTO> {
    const heatmapTier:Tier = await this.heatmapService.getHeatmapTier(heatmap_tier_id);

    return {
      statusCode: HttpStatus.OK,
      data: heatmapTier,
    };
  }

  @Put('v1/tiers/:heatmap_tier_id')
  async updateTier(@Req() request, @Param('heatmap_tier_id') heatmap_tier_id: string, @Body() heatmap_tier: TierBase): Promise<TierResponseDTO> {
    const user = await User.getUserByRequest(request);
    const saved = await this.heatmapService.saveHeatmapTier({
      ...heatmap_tier,
      heatmap_tier_id: heatmap_tier_id,
    })

    if (saved.heatmap_tier_id) {
      Audit.log(request, auditEventId.HEATMAP_TIER_EDIT, heatmap_tier.label, user.user_id);
      return {
        statusCode: HttpStatus.OK,
        message: 'Heatmap tier successfully updated',
        data: saved,
      };
    } else {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'Heatmap tier was not updated',
          error: 'bad request',
        },
        HttpStatus.BAD_REQUEST
      );
    }
  }

  @Delete('v1/tiers/:heatmap_tier_id')
  async deleteTier(@Req() request, @Param('heatmap_tier_id') heatmap_tier_id: string): Promise<BasicResponseDTO> {
    const user = await User.getUserByRequest(request);
    const heatMapTier = await this.heatmapService.getHeatmapTier(heatmap_tier_id);
    const deleted = await this.heatmapService.deleteHeatmapTier(heatmap_tier_id)

    if (deleted.affected === 1) {
      Audit.log(request, auditEventId.HEATMAP_TIER_DELETE, heatMapTier.label, user.user_id);
      return {
        statusCode: HttpStatus.OK,
        message: 'Heatmap tier successfully deleted'
      };
    } else {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'Heatmap tier was not deleted',
          error: 'bad request',
        },
        HttpStatus.BAD_REQUEST
      );
    }
  }

  @Post('v1/tiers')
  async saveTier(@Req() request, @Body() heatmap_tier: TierBase): Promise<TierResponseDTO> {
    const saved = await this.heatmapService.saveHeatmapTier(heatmap_tier);
    const user = await User.getUserByRequest(request);

    if (saved.heatmap_tier_id) {
      Audit.log(request, auditEventId.HEATMAP_TIER_ADD, heatmap_tier.label, user.user_id);
      return {
        statusCode: HttpStatus.CREATED,
        message: 'Heatmap tier successfully created',
        data: saved,
      };
    } else {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'Heatmap tier was not saved',
          error: 'bad request',
        },
        HttpStatus.BAD_REQUEST
      );
    }
  }

  @Get('v1/devices')
  async devices(): Promise<DevicesResponseDTO> {
    let devices: Device[] = [];
    const items = await this.heatmapService.getDevices();
    for (const item of items) {
      let pools: Pool[] = [];
      for (const child of item.children) {
        if (child._child) {
          if (child._child.subsystem === 'pool') {
            pools.push({
              label: child._child.label,
              item_id: child._child.item_id,
              heatmap_tier_id: child._child.heatmap_tier_item
                ? child._child.heatmap_tier_item.heatmap_tier_id
                : null
            })
          }
        }
      }
      devices.push({
        label: item.label,
        pools: pools
      })
    }

    return {
      statusCode: HttpStatus.OK,
      data: devices,
    };
  }

  @ApiBody({
    isArray: true,
    type: Device,
  })
  @Post('v1/devices')
  async saveDevices(@Req() request, @Body() devices: Device[]): Promise<DevicesResponseDTO> {
    const user = await User.getUserByRequest(request);
    // get old items
    let oldDevices =  (await this.devices()).data

    let heatmapTierItems: HeatmapTierItem[] = [];
    let deletedTiers:string[] = [];
    for (const device of devices) {
      for (const pool of device.pools) {
        if (pool.heatmap_tier_id) {
          heatmapTierItems.push({
            item_id: pool.item_id,
            heatmap_tier_id: pool.heatmap_tier_id,
          });
        } else {
          deletedTiers.push(pool.item_id)
        }
      }
    }
    const saved = await this.heatmapService.saveHeatmapTierItems(heatmapTierItems);
    await this.heatmapService.deleteHeatmapTierItemsByIds(deletedTiers);

    if (saved.length >= 1) {
      const devices = await this.devices();
      const diff = diffObjects(oldDevices, devices.data);
      let changedPools = [];
      if (diff.length > 0) {
        changedPools = diff.map(obj => obj.path.split('.')[0])
      }

      for (const changePool of changedPools) {
        Audit.log(request, auditEventId.HEATMAP_CONFIGURATION_EDIT, devices.data[changePool].label, user.user_id);
      }

      return {
        statusCode: HttpStatus.CREATED,
        message: 'Heatmap devices successfully saved',
        data: devices.data,
      };
    } else {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'Heatmap devices was not updated',
          error: 'bad request',
        },
        HttpStatus.BAD_REQUEST
      );
    }
  }

  @Post('v1/items')
  async saveHeatmapTierItem(@Body() heatmapTierItems: HeatmapTierItem[]): Promise<BasicResponseDTO> {
    const saved = await this.heatmapService.saveHeatmapTierItems(heatmapTierItems);
    if (saved.length >= 1) {
      return {
        statusCode: HttpStatus.CREATED,
        message: 'Heatmap tier items successfully saved',
      };
    } else {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'Heatmap tier items was not saved',
          error: 'bad request',
        },
        HttpStatus.BAD_REQUEST
      );
    }
  }
}
