import { createSchema } from '../CustomSchema';

export const ApplicationTask = createSchema({
  schema: 'metrics',
  name: 'metrics_application_task',
  override: { withoutMinValues: true },
  columns: {
    duration: {},
  },
});
