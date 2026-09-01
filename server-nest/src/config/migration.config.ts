import { DataSource } from "typeorm";
import { databaseConfiguration } from "./dataSource";
import { StorageDriver, addTransactionalDataSource, getDataSourceByName, initializeTransactionalContext } from "typeorm-transactional";

const getDataSource = async () => {
  initializeTransactionalContext({ storageDriver: StorageDriver.AUTO });
  return getDataSourceByName('default') || addTransactionalDataSource(new DataSource({
    ...await databaseConfiguration(),
    type: 'postgres',
  }));
}

export default getDataSource();