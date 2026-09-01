import { getDataSource } from "@xormon/config/dataSource";
import { ItemProperty } from "@xormon/entity/itemProperty.entity";
import { In } from "typeorm";
import { GraphTablePropertyItem } from "@xormon/common/pageResponse.dto";
import { ItemInterface } from "@xormon/entity/itemInterface.entity";

interface ItemProperties {
    [itemId: string]: {
        [propertyKey: string]: string;
    }
}

export interface ItemSingleProperty {
    [itemId: string]: GraphTablePropertyItem;
}

export class ItemPropertiesWrapper {
    static async getProperties(itemIds: string[], properties: string[]): Promise<ItemProperties> {
        let itemProperties: ItemProperties = {};

        const propertiesFromDb = await getDataSource().getRepository(ItemProperty).find({
            where: {
                item_id: In(itemIds),
                property_name: In(properties)
            }
        });

        propertiesFromDb.forEach(property => {
            if (!itemProperties[property.item_id]) {
                itemProperties[property.item_id] = {
                    [property.property_name]: property.property_value
                }
            } else {
                itemProperties[property.item_id][property.property_name] = property.property_value
            }
        })

        return itemProperties;
    }

    static async getProperty(itemIds: string[], property: string): Promise<ItemSingleProperty> {
        let itemProperties: ItemSingleProperty = {};

        const propertiesFromDb = itemIds.length > 65535
            ?
            await getDataSource()
                .getRepository(ItemProperty)
                .createQueryBuilder("item_properties").
                where("item_properties.item_id = ANY (:itemIds) AND item_properties.property_name = :property", { itemIds, property }).getMany()
            :
            await getDataSource().getRepository(ItemProperty).find({
                where: {
                    item_id: In(itemIds),
                    property_name: property
                }
            });

        propertiesFromDb.forEach(property => {
            itemProperties[property.item_id] = {
                value: property.property_value
            }
        })

        return itemProperties;
    }

    static async getPropertiesStructurized(itemIds: string[], properties: string[]): Promise<{ [property: string]: ItemSingleProperty }> {

        let propertiesStructurized: { [property: string]: ItemSingleProperty } = {};

        for(const property of properties){
            propertiesStructurized[property] = {};
            for(const itemId of itemIds){
                propertiesStructurized[property][itemId] = {
                    value: undefined
                };
            }
        }

        const propertiesFromDb = itemIds.length > 65535
            ?
            await getDataSource()
                .getRepository(ItemProperty)
                .createQueryBuilder("item_properties").
                where("item_properties.item_id = ANY (:itemIds) AND item_properties.property_name IN (:...properties)", { itemIds, properties }).getMany()
            :
            await getDataSource().getRepository(ItemProperty).find({
                where: {
                    item_id: In(itemIds),
                    property_name: In(properties)
                }
            });

        for (const property of propertiesFromDb) {
            propertiesStructurized[property.property_name][property.item_id] = {
                value: property.property_value
            }

        }

        return propertiesStructurized;
    }

    static async getInterfaceAsProperties(interfaceIds: string[]): Promise<{ [key: string]: ItemSingleProperty }> {
      let itemProperties: { [key: string]: ItemSingleProperty } = {
        mac: {},
        ips: {},
      };

      // default values
      interfaceIds.forEach(interfaceId => {
        itemProperties["mac"][interfaceId] = {
          value: "",
        };
        itemProperties["ips"][interfaceId] = {
          value: "",
        };
      });

      const interfaces = await getDataSource()
        .getRepository(ItemInterface)
        .find({
          relations: {
            _ips: true,
          },
          where: {
            interface_item_id: In(interfaceIds),
          },
        });

      interfaces.forEach(iface => {
        itemProperties["mac"][iface.interface_item_id] = {
          value: iface.mac,
        };
        itemProperties["ips"][iface.interface_item_id] = {
          value: iface._ips.map(ip => ip.ip).join(", "),
        };
      });

      return itemProperties;
    }
}