import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { AgentMapping } from '@xormon/entity/agentMapping.entity';
import { As400 } from '@xormon/service/menu/menu/As400';
import { LinuxServerPage, mergeAgentTabs } from '@xormon/service/menu/menu/Linux';
import { User } from '@xormon/service/users/User';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { WindowsServerPage } from '@xormon/service/menu/menu/Windows';
import { Repository } from 'typeorm';

@Injectable()
export class AgentMappingInterceptor implements NestInterceptor {
  constructor(
    @InjectRepository(AgentMapping) private agentMappingRepository: Repository<AgentMapping>
  ) { }

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<any>> {
    const request = context.switchToHttp().getRequest();
    const response = context.switchToHttp().getResponse();
    const caller = context.getHandler().name;

    const url = response.req.url;
    const tmpUrl = new URL('https://do.not.care' + url);
    let itemId = tmpUrl.searchParams.get('item_id') ?? tmpUrl.searchParams.get('ids');

    if (itemId && itemId.includes(":::")) {
      itemId = itemId.split(":::")[0];
    }

    itemId = itemId ? itemId.replaceAll(" ", "+") : itemId;

    /* find mapping */
    let agent, page;
    let is_skytap_vm = false;
    try {
      if (caller === 'getPage' && itemId) {
        agent = await this.agentMappingRepository.findOne({ where: { item_id: itemId } });
        if (agent && agent !== null) {
          let agentPage;
          if (agent.agent_id.startsWith('as400_')) {
            agentPage = new As400.ServerPage(agent.agent_id, request);
          }
          else if (agent.agent_id.startsWith('cloud_power')) {
            if (url.includes("/powervm?")) {
              agentPage = new LinuxServerPage(agent.agent_id, request);
            }
          }
          else if (agent.agent_id.startsWith('skytap')) {
            is_skytap_vm = true;
            agentPage = new LinuxServerPage(agent.agent_id, request);
          }
          else if (agent.type === 'windows') {
            // windows agent
            agentPage = new WindowsServerPage(agent.agent_id, request);
          }
          else {
            agentPage = new LinuxServerPage(agent.agent_id, request);
          }
          if (agentPage) {
            page = await agentPage.getPage();
          }
        }
      }
    } catch (err) {
      console.error(err);
      // TODO pass warning, keep rest of page in response
    }

    return next
      .handle()
      .pipe(
        map(async (data) => {
          /* apply mapping */
          data = await data; // resolve promise

          if (caller === 'getPage' && itemId && data.data && data.data.tabs && page && page !== null) {

            // remove os agent summary
            page.tabs = page.tabs.filter(tab => !tab.title.includes("Summary"));

            if (is_skytap_vm) {
              const overview = data.data.tabs.shift();
              data.data.tabs.shift();
              data.data.tabs.unshift(overview, ...page.tabs);
            } else {
              // merge agent tabs into the page
              data.data.tabs = mergeAgentTabs(data.data.tabs, page.tabs);
            }
          }

          return data;
        })
      );
  }
}
