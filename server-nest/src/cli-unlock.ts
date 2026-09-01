import { DataSource, In } from 'typeorm';
import { User } from './service/users/User';
import { initializeTransactionalContext, StorageDriver } from 'typeorm-transactional';
import { getDataSource, createDataSource } from './config/dataSource';

async function unlock() {
  const args = process.argv.slice(2);

  if (args.length < 2 || args[0] !== 'unlock') {
    console.log('exit')
    process.exit(1);
  }

  const targetUsername = args[1];

  if (getDataSource() === undefined) {
    await createDataSource();
    initializeTransactionalContext({ storageDriver: StorageDriver.AUTO });
  }
  try {
    const update = await User.resetLoginAttempts(targetUsername);

    if (update.affected && update.affected > 0) {
      console.log(`User "${targetUsername}" has been unlocked successfully.`);
    } else {
      console.log(`User "${targetUsername}" not found or could not be unlocked.`);
    }
  } catch (error) {
    console.error(`Error: ${error.message}`);
  }
}

unlock();