import { RecentlySearchedResponseDTO } from "@xormon/common/recentlySearched.dto";
import { getDataSource } from "@xormon/config/dataSource";
import { ObjectItem } from "@xormon/entity/objectItem.entity";
import { RecentlySearched } from "@xormon/entity/recentlySearched.entity";
import { User as UserEntity } from '@xormon/entity/user.entity';
import { XormonException } from "@xormon/exception/xormon.exception";
import { FindManyOptions, LessThan, LessThanOrEqual, MoreThanOrEqual } from "typeorm";

export class RecentlySearchedWrapper {
  constructor() {}

  static MAX_SIZE = 40;


  async getRecentlySearched(user_id?: string, limit?: number): Promise<RecentlySearchedResponseDTO> {
    let queryOptions: FindManyOptions<RecentlySearched> = {};

    queryOptions.where = { user_id };
    
    if (limit) {
      queryOptions.take = limit;
      queryOptions.order = { updatedAt: 'DESC' };
    }

    const recentlySearched = await getDataSource()
        .getRepository(RecentlySearched)
        .find(queryOptions);

    return { data: recentlySearched };
  }

  async getAllRecentlySearched(): Promise<RecentlySearchedResponseDTO> {
    const allRecentlySearched = await getDataSource()
        .getRepository(RecentlySearched)
        .find();

    return { data: allRecentlySearched};
  }

  async addRecentlySearched(user_id: string, search_query: string): Promise<[string, string]> {
    const repository = getDataSource().getRepository(RecentlySearched);
    
    // Check if the search query already exists for the user
    const existing = await repository.findOne({ where: { user_id, search_query } });
  
    if (existing) {
      // Update the existing record's updatedAt timestamp
      existing.updatedAt = new Date().toISOString();
      await repository.save(existing);
      return [user_id, search_query];
    }
  
    // Fetch all recently searched queries for the user
    const recentlySearched = await repository.find({ where: { user_id }, order: { updatedAt: 'ASC' } });
    
    const userIdToNum = parseInt(user_id);

    const userProps = await RecentlySearchedWrapper.getUserById(userIdToNum);

    // if defined, use the user's configuration for the search history limit
    // else use MAX_SIZE
    
    let searchHistoryLimit = userProps.configuration.searchHistoryLimit;

    if (searchHistoryLimit === undefined || searchHistoryLimit === null) {
      searchHistoryLimit = RecentlySearchedWrapper.MAX_SIZE;
    }

    if (recentlySearched.length >= searchHistoryLimit) {
      // Delete the oldest entry if it exceeds the maximum size
      const oldest = recentlySearched[0];
      await repository.delete({ recent_search_id: oldest.recent_search_id });
    }
  
    // Add the new search query
    const newSearch = repository.create({ user_id, search_query, updatedAt: new Date().toISOString() });
    await repository.save(newSearch);
  
    return [user_id, search_query];
  }

  async deleteRecentlySearched(user_id: string, search_query: string): Promise<[string, string]> {
    const recentlySearched = await getDataSource()
      .getRepository(RecentlySearched)
      .find({ where: { user_id, search_query } });

    if (recentlySearched.length === 0) {
      throw new Error('No such query found in recently searched');
    }

    await getDataSource()
      .getRepository(RecentlySearched)
      .delete({ user_id, search_query });

    return [user_id, search_query];
  }

  async findRecentlySearched(user_id: string, search_query: string): Promise<RecentlySearchedResponseDTO> {
    const recentlySearched = await getDataSource()
      .getRepository(RecentlySearched)
      .find({ where: { user_id, search_query } });

    return { data: recentlySearched };
  }

  async findRecentlySearchedById(recent_search_id: string): Promise<RecentlySearchedResponseDTO> {
    const recentlySearched = await getDataSource()
      .getRepository(RecentlySearched)
      .find({ where: { recent_search_id } });

    return { data: recentlySearched };
  }

  async deleteRecentlySearchedById(recent_search_id: string): Promise <string> {
    const recentlySearched = await getDataSource()
      .getRepository(RecentlySearched)
      .find({ where: { recent_search_id } });

    if (recentlySearched.length === 0) {
      throw new Error('No such query found in recently searched');
    }

    await getDataSource()
      .getRepository(RecentlySearched)
      .delete({ recent_search_id });

    return recentlySearched[0].search_query;
  }

  // delete all recently searched queries from the database, keep the table
  async deleteAllRecentlySearched(): Promise<void> {
    await getDataSource()
      .getRepository(RecentlySearched)
      .delete({});
  }

  static async getUserById(userId: number) {
    return await getDataSource().getRepository(UserEntity).findOne({ 
      where: {
        user_id: userId  
      }
    });
  }

}