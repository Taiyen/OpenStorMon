import { ToolDefinition } from './ToolDefinition';
import { getDataSource } from '@xormon/config/dataSource';
import { TagValue } from '@xormon/entity/tagValue.entity';

export const TagsTool: ToolDefinition = {
  NAME: 'tags',
  DESCRIPTION: 'Returns all tags.',
  INPUT_SCHEMA: {
    type: 'object',
    properties: {
    },
    required: [],
  },
  execute: async (input: { [key: string]: string | string[] }): Promise<string> => {
    return await getTags();
  },
};

export const getTags = async (): Promise<string> => {
    const tags = await getDataSource().getRepository(TagValue).find({
      relations: {
        tagLabel: true,
      }
    });

    if (tags.length === 0) {
        return 'No tags found.';
    }

    let response = `Found tags:\n`;
    for (const tag of tags) {
        const tagValue = tag.tagLabel.include_self
            ? tag.tagLabel.label
            : `${tag.value} [Category: ${tag.tagLabel.label}]`;
        response += `- ${tagValue}\n`;
    }

    return response;
};
