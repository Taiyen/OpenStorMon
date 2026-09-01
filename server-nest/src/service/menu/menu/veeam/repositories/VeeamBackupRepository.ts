import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { VeeamRepository } from './VeeamRepository';
import { Repository } from 'typeorm';
import { IVeeamRepository } from './IVeeamRepository';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { In } from 'typeorm';

const HWTYPE = HwTypeKey.VEEAM;

// Repository type mapping
const REPOSITORY_INFO_MAPPING = {
  'backuprepository': 'backuprepositoryinfo',
  'objectstorage': 'objectstorageinfo',
  'scaleoutrepository': 'scaleoutrepositoryinfo'
};

export class VeeamBackupRepository extends VeeamRepository implements IVeeamRepository {
  constructor(objectItemsRepository: Repository<ObjectItem>) {
    super(objectItemsRepository);
    // console.log('[VeeamBackupRepository] Initialized');
  }

  /**
   * Gets info subsystem for given repository type
   * @param subsystem Repository subsystem
   * @returns Info subsystem
   */
  private getInfoSubsystem(subsystem: string): string {
    return REPOSITORY_INFO_MAPPING[subsystem] || 'backuprepositoryinfo';
  }

  /**
   * Finds repositories and their info items
   * @param subsystems List of subsystems to search
   * @param parentId Parent ID
   * @returns Promise with repositories and their info items
   */
  async findRepositoriesWithInfo(subsystems: string[], parentId: string): Promise<ObjectItem[]> {
    // Get all repositories
    const repositories = await Promise.all(
      subsystems.map(subsystem => this.findBySubsystem(subsystem, parentId))
    );
    const allRepositories = repositories.flat();

    // Get info items for each repository
    const infoItems = await Promise.all(
      allRepositories.map(repo => {
        const infoSubsystem = this.getInfoSubsystem(repo.subsystem);
        return this.findBySubsystem(infoSubsystem, repo.item_id);
      })
    );

    return infoItems.flat();
  }

  /** Direct architecture folder children from microservice (virtual menu folder nodes). */
  async findArchitectureChildren(parentItemId: string): Promise<ObjectItem[]> {
    try {
      return await this.objectItemsRepository.find({
        where: {
          hw_type: HWTYPE,
          parents: { parent: parentItemId }
        },
        relations: ['parents']
      });
    } catch (error) {
      console.error(`[VeeamBackupRepository.findArchitectureChildren] Error for ${parentItemId}:`, error);
      return [];
    }
  }

  /**
   * Finds items by parent ID
   * @param parentId Parent ID to search for
   * @returns Promise with found items
   */
  async findByParentId(parentId: string): Promise<ObjectItem[]> {
    // console.log(`[VeeamBackupRepository.findByParentId] Searching for items with parentId: ${parentId}`);
    const items = await this.objectItemsRepository.find({
      where: {
        hw_type: HWTYPE,
        parents: {
          parent: parentId
        }
      }
    });
    // console.log(`[VeeamBackupRepository.findByParentId] Found ${items.length} items`);
    return items;
  }

  /**
   * Finds an item by ID
   * @param id Item ID to find
   * @returns Promise with found item or null
   */
  async findById(id: string): Promise<ObjectItem | null> {
    // console.log(`[VeeamBackupRepository.findById] Searching for item with id: ${id}`);
    const item = await this.objectItemsRepository.findOne({
      where: {
        hw_type: HWTYPE,
        item_id: id
      }
    });
    // console.log(`[VeeamBackupRepository.findById] Found item: ${item ? 'yes' : 'no'}`);
    return item;
  }

  /**
   * Finds items by subsystem and parent ID
   * @param subsystem Subsystem to search in
   * @param parentId Parent ID or array of parent IDs
   * @returns Promise with found items
   */
  async findBySubsystem(subsystem: string, parentId: string | string[]): Promise<ObjectItem[]> {
    // console.log(`[VeeamBackupRepository.findBySubsystem] Searching for items with subsystem: ${subsystem}, parentId: ${JSON.stringify(parentId)}`);

    const where: any = {
      hw_type: HWTYPE,
      subsystem: subsystem
    };

    if (Array.isArray(parentId)) {
      where.parents = {
        parent: In(parentId)
      };
    } else {
      where.parents = {
        parent: parentId
      };
    }

    // console.log(`[VeeamBackupRepository.findBySubsystem] Query where clause: ${JSON.stringify(where)}`);

    try {
      // Pokud je parentId prázdný string, zkusíme najít všechny položky daného subsystému bez filtru podle parentId
      if (parentId === '') {
        // console.log(`[VeeamBackupRepository.findBySubsystem] Empty parentId, searching without parent filter`);
        const items = await this.objectItemsRepository.find({
          where: {
            hw_type: HWTYPE,
            subsystem: subsystem
          },
          relations: {
            parents: true
          }
        });
        // console.log(`[VeeamBackupRepository.findBySubsystem] Found ${items.length} items without parent filter`);
        return items;
      }

      const items = await this.objectItemsRepository.find({
        where,
        relations: {
          parents: true
        }
      });
      // console.log(`[VeeamBackupRepository.findBySubsystem] Found ${items.length} items`);
      return items;
    } catch (error) {
      console.error(`[VeeamBackupRepository.findBySubsystem] Error: ${error.message}`);
      throw error;
    }
  }

  /**
   * Finds items by multiple subsystems and parent ID
   * @param subsystems Array of subsystems to search in
   * @param parentId Parent ID
   * @returns Promise with found items
   */
  async findBySubsystems(subsystems: string[], parentId: string): Promise<ObjectItem[]> {
    // console.log(`[VeeamBackupRepository.findBySubsystems] Searching for items with subsystems: ${JSON.stringify(subsystems)}, parentId: ${parentId}`);
    const items = await this.objectItemsRepository.find({
      where: {
        hw_type: HWTYPE,
        subsystem: In(subsystems),
        parents: {
          parent: parentId
        }
      }
    });
    // console.log(`[VeeamBackupRepository.findBySubsystems] Found ${items.length} items`);
    return items;
  }

  /**
   * Finds an item by subsystem and ID
   * @param subsystem Subsystem to search in
   * @param id Item ID
   * @returns Promise with found item or null
   */
  async findBySubsystemAndId(subsystem: string, id: string): Promise<ObjectItem | null> {
    // console.log(`[VeeamBackupRepository.findBySubsystemAndId] Searching for item with subsystem: ${subsystem}, id: ${id}`);
    const item = await this.objectItemsRepository.findOne({
      where: {
        hw_type: HWTYPE,
        subsystem: subsystem,
        item_id: id
      }
    });
    // console.log(`[VeeamBackupRepository.findBySubsystemAndId] Found item: ${item ? 'yes' : 'no'}`);
    return item;
  }

  /**
   * Finds a server and its parent
   * @param serverId Server ID
   * @returns Promise with server and parent info
   */
  async findServerWithParent(serverId: string): Promise<{ server: ObjectItem | null, parent: ObjectItem | null }> {
    // console.log(`[VeeamBackupRepository.findServerWithParent] Searching for server with id: ${serverId}`);
    const server = await this.objectItemsRepository.findOne({
      where: {
        hw_type: HWTYPE,
        item_id: serverId
      },
      relations: {
        parents: true
      }
    });

    if (!server) {
      // console.log(`[VeeamBackupRepository.findServerWithParent] Server not found`);
      return { server: null, parent: null };
    }

    const parentId = server.parents?.[0]?.parent;
    // console.log(`[VeeamBackupRepository.findServerWithParent] Found server, parentId: ${parentId}`);
    const parent = parentId ? await this.findById(parentId) : null;

    return { server, parent };
  }
}