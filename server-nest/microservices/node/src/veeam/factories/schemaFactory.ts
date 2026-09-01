import { schemaMappingV22 } from '../api/v2.2/schemaMapping';
//import { schemaMappingV23 } from '../api/v2.3';


import { SchemaMapping } from '../Types';

export function getSchemaMappingForVersion(apiVersion: string): SchemaMapping {

  switch (apiVersion) {
    // case 'v2.3':
    //   return schemaMappingV23;

    case 'v2.2':
    default:
      return schemaMappingV22;
  }
}