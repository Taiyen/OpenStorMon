import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { getDataSource } from '@xormon/config/dataSource';
import { ObjectItem } from '@entity/objectItem.entity';
import { netflowLazyTab } from '@xormon/service/menu/menu/NetflowTraffic';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

/**
 * Appends a lazy NetFlow tab (conversations of the item's IP addresses, see
 * netflowLazyTab()) as the very last tab of an item page, when the item has
 * IPs in item_ips (directly, not via its children) and there is NetFlow data
 * for them. Only on the item's own page (route param `type` = the item's
 * subsystem), not on other pages carrying its item_id. Must be listed before
 * AgentMappingInterceptor, so it runs after the agent tabs are merged in.
 */
@Injectable()
export class NetflowInterceptor implements NestInterceptor {

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<any>> {
    const request = context.switchToHttp().getRequest();
    const response = context.switchToHttp().getResponse();
    const pageType: string | undefined = request.params?.type;
    const caller = context.getHandler().name;

    const tmpUrl = new URL('https://do.not.care' + response.req.url);
    let itemId = tmpUrl.searchParams.get('item_id') ?? tmpUrl.searchParams.get('ids');

    if (itemId && itemId.includes(":::")) {
      itemId = itemId.split(":::")[0];
    }

    itemId = itemId ? itemId.replaceAll(" ", "+") : itemId;

    return next
      .handle()
      .pipe(
        map(async (data) => {
          data = await data; // resolve promise

          if (caller !== 'getPage' || !itemId || !pageType || !data?.data?.tabs) {
            return data;
          }

          try {
            const item = await getDataSource().getRepository(ObjectItem).findOne({ where: { item_id: itemId }, select: { item_id: true, subsystem: true } });
            if (item?.subsystem !== pageType && !['esxi-lan', 'device-totals'].includes(pageType)) {
              return data;
            }

            const netflowTab = await netflowLazyTab(itemId);
            if (netflowTab) {
              data.data.tabs.push(netflowTab);
            }
          } catch (err) {
            // keep the page without the NetFlow tab
            console.error(err);
          }

          return data;
        })
      );
  }
}
