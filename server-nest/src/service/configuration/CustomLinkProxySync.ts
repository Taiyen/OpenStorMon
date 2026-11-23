import { CustomLink } from '@entity/customLink.entity';
import { TargetDestination } from '@entity/targetDestination.entity';
import { License } from '@xormon/config/License';
import { PROTO } from '@common/hostcfgs/hostcfgData.types';
import { RequestBuilder, RequestMethod } from '@xormon/request/request.builder';
import { CustomLinkSyncPayload } from '@dto/customLinks.dto';

export async function pushCustomLinksToDestinations(
  hostcfg_id: string,
  links: CustomLink[],
  destinations: TargetDestination[],
): Promise<void> {
  if (!destinations || destinations.length === 0 || !(await License.hasAnyValid())) {
    return;
  }

  const payload: CustomLinkSyncPayload = {
    hostcfg_id,
    links: links.map(link => ({
      label: link.label,
      url: link.url,
      color: link.color,
      newTab: link.newTab,
      ...(link.item_id ? { item_id: link.item_id } : {}),
    })),
  };

  await Promise.all(destinations.map(async destination => {
    try {
      await new RequestBuilder(PROTO.HTTPS, `https://${destination.destination}:${destination.port}/api/proxy/v1/custom-links`, RequestMethod.POST)
        .addAgent()
        .setHeaders({ Authorization: 'Bearer ' + destination.token })
        .setBody(payload)
        .setRequestTimeout(5000)
        .processRequest();
    } catch (error) {
      console.error(`[CustomLinkProxySync] Failed to sync custom links for hostcfg ${hostcfg_id} to destination ${destination.destination}:${destination.port}`, error);
    }
  }));
}
