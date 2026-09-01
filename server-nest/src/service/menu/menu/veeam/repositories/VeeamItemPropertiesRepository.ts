import { ItemProperty } from '@xormon/entity/itemProperty.entity';
import { VeeamRepository } from './VeeamRepository';
import { In } from 'typeorm';

/**
 * Repository for handling Veeam item properties
 */
export class VeeamItemPropertiesRepository extends VeeamRepository {
  /**
   * Gets all properties for a given item ID
   * @param itemId Item ID to get properties for
   * @returns Promise with properties as key-value pairs
   */
  public async getPropertiesForItem(itemId: string): Promise<Record<string, string>> {
    const properties = await this.itemPropertiesRepository.find({
      where: { item_id: itemId }
    });

    return properties.reduce((acc, prop) => {
      acc[prop.property_name] = prop.property_value;
      return acc;
    }, {} as Record<string, string>);
  }

  /**
   * Gets specific properties for a given item ID
   * @param itemId Item ID to get properties for
   * @param propertyNames Array of property names to get
   * @returns Promise with properties as key-value pairs
   */
  public async getSpecificPropertiesForItem(itemId: string, propertyNames: string[]): Promise<Record<string, string>> {
    const properties = await this.itemPropertiesRepository.find({
      where: {
        item_id: itemId,
        property_name: In(propertyNames)
      }
    });

    return properties.reduce((acc, prop) => {
      acc[prop.property_name] = prop.property_value;
      return acc;
    }, {} as Record<string, string>);
  }
}