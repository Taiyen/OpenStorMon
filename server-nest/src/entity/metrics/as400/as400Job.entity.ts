import { createSchema } from '../CustomSchema';

export const As400Job = createSchema({
  schema: 'metrics',
  name: 'metrics_as400_job',
  override: { withoutMinValues: true },
  columns: {
    percent_used: {},
    diskIO_total: {},
    proctime_total: {},
  },
});
