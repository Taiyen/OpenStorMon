import { App } from '@xormon/service/configuration/App';
import { ToolDefinition } from './ToolDefinition';
import { getClassDefinitions } from '@xormon/service/metrics/Definitions';
import { Architecture } from '@xormon/service/architecture/Architecture';
import { getDataSource } from '@xormon/config/dataSource';
import { HwType } from '@xormon/entity/hwType.entity';

// export const TECHNOLOGIES = (): string[] => {
//   let technologies: string[] = [];
//   const classes = getClassDefinitions();
//   const classKeys: string[] = Object.keys(classes);

//   for (const classKey in classKeys) {
//     const classKeyLabel = classKeys[classKey];
//     technologies.push(classes[classKeyLabel].label);
//     for (const technology in classes[classKeyLabel]['technology']) {
//       technologies.push(`(key: ${technology}, label: ${classes[classKeyLabel]['technology'][technology].label})`);
//     }
//   }
//   return technologies;
// }

export const TechnologiesTool: ToolDefinition = {
  NAME: 'technologies',
  DESCRIPTION: 'Returns all available technologies. Include labels in the output. For tools calls, use keys only.',
  INPUT_SCHEMA: {
    type: 'object',
    properties: {
    },
    required: [],
  },
  execute: async (input: { [key: string]: string | string[] }): Promise<string> => {
    let technologies: string[] = [];

    const activeHwTypes = await App.getActiveHwTypes();
    const hwTypes = await getDataSource().getRepository(HwType).find({ relations: { _class: true } });
    const classes = await Architecture.getClasses(true);
    for (const classKey in classes) {
      if (classes[classKey].hw_types.some(hwType => activeHwTypes.includes(hwType.hw_type))) {
        technologies.push(`(key: ${classes[classKey].class}, label: ${classes[classKey].label})`);
      }
    }
    for (const hwType of hwTypes) {
      if (hwType.hw_type === 'application') continue;
      if (activeHwTypes.includes(hwType.hw_type)) {
        technologies.push(`(key: ${hwType.hw_type}, label: ${hwType.label}, sub technology of ${hwType._class.label})`);
      }
    }

    //console.log(technologies);

    return `Available technologies: ${technologies.filter(t => t !== 'linux').join(', ')}`;
  },
};