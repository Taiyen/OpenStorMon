import { FindManyOptions, FindOptionsWhere, Repository } from "typeorm";

/**
 * Filters children of a given instance based on a specified class type.
 *
 * @param ins the instance with a method `getChildren()`
 * @param cls the class constructor used for filtering and instantiation
 *
 * @return a promise that resolves to the result of calling
 * either `getChildrenAcl` or `getChildren` on the new instance of `cls`
 */
export async function filterChildren(ins, cls) {
  const children = await ins.getChildren();
  const menu = children.filter((x) => x._new === cls)[0];
  const folder = new cls(menu.itemId);
  return await ((folder.getChildrenAcl ?? folder.getChildren).bind(folder))();
}

export async function* countAndFindChunkGenerator<T>(repository: Repository<T>, findOptions: FindManyOptions<T>, chunkSize = 1000): AsyncGenerator<T[]> {
  const totalCount = await repository.count(findOptions.where as FindOptionsWhere<T>);
  return yield* findChunkGenerator(repository, findOptions, chunkSize, totalCount);
}

export async function* findChunkGenerator<T>(repository: Repository<T>, findOptions: FindManyOptions<T>, chunkSize = 1000, max?: number): AsyncGenerator<T[]> {

  let offset = 0;

  while (true) {
    const results = await repository.find({
      ...findOptions,
      skip: offset,
      take: chunkSize,
    });

    if (results.length === 0) {
      break;
    }

    yield results;
    offset += chunkSize;
  }

}

export async function spreadAllChunks<T>(generator: AsyncGenerator<T[]>): Promise<T[]> {
  const allItems: T[] = [];
  for await (const chunk of generator) {
    allItems.push(...chunk);
  }
  return allItems;
}
