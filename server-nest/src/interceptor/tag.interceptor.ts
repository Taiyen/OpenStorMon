import { CallHandler, CanActivate, ExecutionContext, HttpStatus, Injectable, NestInterceptor } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ItemsResponseDTO } from '@dto/architecture.dto';
import { User as UserEntity } from '@entity/user.entity';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { User } from '@xormon/service/users/User';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { Repository } from 'typeorm';
import { TagService } from '@xormon/service/tag/tag.service';
import { Tag } from "@dto/tag.dto";

@Injectable()
export class TagInterceptor implements NestInterceptor {
  constructor(
    @InjectRepository(UserEntity) private usersRepository: Repository<UserEntity>,
    private readonly tagService: TagService
  ) { }

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<any>> {
    const request = context.switchToHttp().getRequest();
    const caller = context.getHandler().name;
    const user = await User.getUserByRequest(request, true);
    const groupIds = user.groups.map(group => group.group_id);
    const isAdminGroup = groupIds.includes(1) && !user.readonly;

    let ret = next.handle();

    if (isAdminGroup) {
      return ret;
    }

    ret = ret.pipe(
      map(async (data: ItemsResponseDTO) => {
        if (["listAllTags", "getTagValuesByName"].includes(caller)) {
          const tags = data.data as Record<string, any>[];

          const idProperty = (caller === "getTagValuesByName")
              ? "tag_value_id"
              : "tag_id";
          const itemsMethod = ((caller === "getTagValuesByName")
              ? this.tagService.getItemIdsForTagValueId
              : this.tagService.getItemIdsForTagId).bind(this.tagService);

          const itemIds = new Set<string>();
          const tagToItemId: Record<string, string[]> = {};
          for (const tag of tags) {
            const tagId = tag[idProperty];
            const items = await itemsMethod(tagId);
            tagToItemId[tagId] = items;
            items.forEach(item => itemIds.add(item));
          };

          const partitioned = await ACLCheck.partition(groupIds, [...itemIds]);
          const partitionedSets: Record<string, Set<string>> = {};
          for (const k in partitioned) {
            partitionedSets[k] = new Set(partitioned[k]);
          }

          // console.dir({ caller, tags, itemIds, tagToItemId, partitionedSets });

          const filtered = tags.map((tag) => ({
            ...tag,
            ...(tagToItemId[tag[idProperty]].some(itemId => partitionedSets.denied.has(itemId) || partitionedSets.visible.has(itemId))
                ? { nodelete: true }
                : {})
          }));

          // console.dir({tags, filtered}, {depth: null});

          return {
            statusCode: data.statusCode,
            message: data.message,
            data: filtered,
          };
        }

        const items = data.data;
        const filtered = await ACLCheck.partitionFilter(groupIds, items);
        return {
          statusCode: data.statusCode,
          message: data.message,
          data: filtered,
        };
      })
    );
    return ret;
  }
}
