import { createSchema } from '../CustomSchema';

export const DockerVolume = createSchema({
  schema: 'metrics',
  name: 'metrics_docker_volume',
  columns: {
    size: {},
  },
  tmpColumns: { avg: [0, 3] },
});
