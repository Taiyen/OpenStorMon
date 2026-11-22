import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { CustomLink } from '@entity/customLink.entity';
import { TargetDestination } from '@entity/targetDestination.entity';
import { TargetDestinationHostcfg } from '@entity/targetDestinationHostcfg.entity';
import { In, Not, Repository } from 'typeorm';
import { License } from '@xormon/config/License';
import { pushCustomLinksToDestinations } from '@xormon/service/configuration/CustomLinkProxySync';

@Injectable()
export class CustomLinkSyncTask {

  constructor(
    @InjectRepository(CustomLink) private customLinksRepository: Repository<CustomLink>,
    @InjectRepository(TargetDestination) private targetDestinationRepository: Repository<TargetDestination>,
    @InjectRepository(TargetDestinationHostcfg) private targetDestinationHostcfgRepository: Repository<TargetDestinationHostcfg>,
  ) { }

  private async getDestinationsForHostcfg(hostcfg_id: string): Promise<TargetDestination[]> {
    const globalDestinations = await this.targetDestinationRepository.findBy({
      target_destination_id: Not(
        In(
          (await this.targetDestinationHostcfgRepository.find())
            .map(destinationHostcfg => destinationHostcfg.target_destination_id)
        )
      )
    });
    const hostcfgDestinations = await this.targetDestinationHostcfgRepository.find({
      where: { hostcfg_id },
      relations: {
        _target_destination: true
      }
    });

    return [...globalDestinations, ...hostcfgDestinations.map(destination => destination._target_destination)];
  }

  async syncAll(): Promise<void> {
    if (!(await License.hasAnyValid())) {
      return;
    }

    const hostcfgIdsWithDestinations = (await this.targetDestinationHostcfgRepository.find()).map(d => d.hostcfg_id);
    const hostcfgIdsWithLinks = (await this.customLinksRepository.find({ select: { hostcfg_id: true } }))
      .map(link => link.hostcfg_id)
      .filter((hostcfg_id): hostcfg_id is string => !!hostcfg_id);

    const hostcfgIds = [...new Set([...hostcfgIdsWithDestinations, ...hostcfgIdsWithLinks])];

    for (const hostcfg_id of hostcfgIds) {
      try {
        const [links, destinations] = await Promise.all([
          this.customLinksRepository.find({ where: { hostcfg_id } }),
          this.getDestinationsForHostcfg(hostcfg_id),
        ]);
        await pushCustomLinksToDestinations(hostcfg_id, links, destinations);
      } catch (error) {
        console.error(`[CustomLinkSyncTask] Failed to reconcile custom links for hostcfg ${hostcfg_id}`, error);
      }
    }
  }
}
