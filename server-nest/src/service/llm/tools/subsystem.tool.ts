import { sharedProperties, ToolDefinition } from './ToolDefinition';
import { getDataSource } from '@xormon/config/dataSource';
import { ILike, In } from 'typeorm';
import { Subsystem } from '@xormon/entity/subsystem.entity';
import { URL } from '../../menu/menu/URL';
import { App } from '@xormon/service/configuration/App';
import { Class } from '@xormon/entity/class.entity';

export const SubsystemsTool: ToolDefinition = {
  NAME: 'subsystems',
  DESCRIPTION: 'Returns all available subsystems. Can be filtered by technology. Include labels in the output. For other tools calls, use keys only. If he didn\'t specify a technology, ask him if he wants to specify a specific technology.',
  INPUT_SCHEMA: {
    type: 'object',
    properties: {
      technology: sharedProperties.technology,
      //parent: sharedProperties.parent,
    },
    required: [],
  },
  execute: async (input: { [key: string]: string | string[] }): Promise<string> => {
    //console.log(input);

    const activeHwTypes = await App.getActiveHwTypes();

    const classes = await getDataSource().getRepository(Class).find();
    let classKeys = classes.map(c => c._class);
    let isClass = classKeys.includes(input.technology as string);
    
    let subsystems = await getDataSource().getRepository(Subsystem).find({
      relations: {
        hw_type_entity: true
      },
      where: input.technology ? [
        { hw_type: isClass ? undefined : input.technology as string, hw_type_entity: isClass ? { class: input.technology as string } : undefined },
        { hw_type_entity: { class: input.technology as string }, hw_type: In(activeHwTypes) }
      ] : undefined,
    });

    const withoutURL = URL.withoutUrl;
    subsystems = subsystems.filter(s => !(withoutURL[s.hw_type]?.[s.subsystem] || withoutURL[s.hw_type_entity.class]?.[s.subsystem]));

    const formattedSubsystems = subsystems.map(s => `Label: ${s.label}, Key: ${s.subsystem} (Technology key: ${s.hw_type}, label: ${s.hw_type_entity?.label})`);
    if (subsystems.find(s => s.subsystem === 'device' && s.hw_type_entity.class === 'storage')) {
      formattedSubsystems.push(`Label: Storage, Key: device (Technology key: storage, label: Storage)`);
    } 
    return formattedSubsystems.join('\n');
  },
};