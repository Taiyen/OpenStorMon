// import {
//     ApiProperty,
//     getSchemaPath,
// } from '@nestjs/swagger';

import { BasicResponseDTO } from "./basicResponse.dto"

export class PublicACLRuleDTO {
  // @ApiProperty({
  //   type: 'string',
  //   format: 'uuid',
  //   example: '123e4567-e89b-12d3-a456-426614174000',
  //   description: 'The UUID of the rule',
  //   required: false,
  // })
  rule_id?: string;

  // @ApiProperty({
  //   type: 'string',
  //   example: 'virtualization',
  //   description: 'The allowed class',
  //   required: false,
  // })
  class?: string;

  // @ApiProperty({
  //   type: 'string[]',
  //   example: ['virtualization', 'san'],
  //   description: 'The allowed classes',
  //   required: false,
  // })
  classes?: string[];

  // @ApiProperty({
  //   type: 'string',
  //   example: 'vmware',
  //   description: 'The allowed hardware type',
  //   required: false,
  // })
  hwType?: string;

  // @ApiProperty({
  //   type: 'string[]',
  //   example: ['vmware', 'proxmox'],
  //   description: 'The allowed hardware types',
  //   required: false,
  // })
  hwTypes?: string[];

  // @ApiProperty({
  //   type: 'string',
  //   example: 'vm',
  //   description: 'The allowed subsystem (hwType must be also present)',
  //   required: false,
  // })
  subsystem?: string;

  // @ApiProperty({
  //   type: 'string',
  //   example: '3FC43EEA-4489-40FB-8BDD-4FD4FA53BF3D',
  //   description: 'The allowed item',
  //   required: false,
  // })
  itemId?: string;

  // @ApiProperty({
  //   type: 'string[]',
  //   example: [
  //     '3FC43EEA-4489-40FB-8BDD-4FD4FA53BF3D',
  //     'vmware_8df25c4a-9e09-444a-999b-ead34a7d7e49_17_domain-c1024_folder_group-v5014'
  //   ],
  //   description: 'The allowed items',
  //   required: false,
  // })
  itemIds?: string[];
}

export type PublicACLRulesDTO = PublicACLRuleDTO[];

export class PublicACLResponseDTO extends BasicResponseDTO {
  // @ApiProperty({
  //   oneOf: [
  //     { type: 'object', $ref: getSchemaPath(PublicACLRuleDTO) },
  //     { type: 'array', items: { $ref: getSchemaPath(PublicACLRuleDTO) } },
  //   ],
  //   description: 'The rule(s)',
  //   required: false,
  // })
  data?: PublicACLRuleDTO | PublicACLRuleDTO[];
}

export class PublicACLSingleResponseDTO extends BasicResponseDTO {
  // @ApiProperty({
  //   type: PublicACLRuleDTO,
  //   description: 'The rule',
  //   required: true,
  // })
  data: PublicACLRuleDTO ;
}

export class PublicACLMultipleResponseDTO extends BasicResponseDTO {
  // @ApiProperty({
  //   type: [PublicACLRuleDTO],
  //   description: 'The rules',
  //   required: true,
  // })
  data: PublicACLRuleDTO[] ;
}

export class PublicACLGroupDTO {
  group_id: number;
  name: string;
  description: string;
  users: string[];
}

export class PublicACLGroupResponseDTO extends BasicResponseDTO {
  data: PublicACLGroupDTO[] ;
}