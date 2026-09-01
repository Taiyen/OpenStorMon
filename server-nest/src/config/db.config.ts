import { registerAs } from '@nestjs/config';
import { databaseConfiguration } from './dataSource';

export default registerAs('database', async () => {
  return {
    ...await databaseConfiguration(),
    autoLoadEntities: true,
    bigNumberStrings: false,
  };
});
