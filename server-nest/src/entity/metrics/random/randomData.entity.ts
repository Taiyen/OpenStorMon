import { EntitySchema } from 'typeorm';

export const RandomData = new EntitySchema({
  schema: 'metrics',
  name: 'metrics_random_data',
  columns: {
    time: {
      type: 'timestamp with time zone',
      primary: true,
      nullable: false,
    },
    item_id: {
      type: String,
      primary: true,
      nullable: false,
    },
    cpu: {
      type: 'int4',
      nullable: true,
    },
  },
});
