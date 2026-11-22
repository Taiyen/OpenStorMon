import { BadRequestException } from '@nestjs/common';
import { PUBLIC_NAME_OPS, PublicNameOp } from '@dto/architecture.dto';

// name_op is opt-in; without it, search keeps the legacy case-insensitive "contains" (% and _ as wildcards)
export type NameSearch = { op: PublicNameOp; value: string };
export type NameSearchInput = { search?: unknown; name_op?: unknown };

/** The name operation of a request, or undefined for the legacy search. 400 for anything it cannot run. */
export function parseNameSearch(input: NameSearchInput): NameSearch | undefined {
  const fail = (message: string): never => { throw new BadRequestException(message); };
  if (input.name_op === undefined) {
    return undefined;
  }
  if (typeof input.name_op !== 'string') {
    fail('name_op must be a string');
  }
  const op = (input.name_op as string).trim().toLowerCase();
  if (!(PUBLIC_NAME_OPS as readonly string[]).includes(op)) {
    fail(`Unsupported name_op; use one of ${PUBLIC_NAME_OPS.join(', ')}`);
  }
  if (input.search !== undefined && typeof input.search !== 'string') {
    fail('search must be a string');
  }
  const value = typeof input.search === 'string' ? input.search.trim() : '';
  if (!value) {
    fail('name_op needs a name in search');
  }
  return { op: op as PublicNameOp, value };
}

// escapes LIKE wildcards so the db's "contains" only narrows candidates; matchesName decides the exact op
export function literalContains(value: string): string {
  let escaped = '';
  for (const character of value) {
    escaped += character === '\\' || character === '%' || character === '_' ? `\\${character}` : character;
  }
  return escaped;
}

/** Whether an object's name matches, ignoring case. */
export function matchesName(label: unknown, filter: NameSearch): boolean {
  if (typeof label !== 'string') {
    return false;
  }
  const name = label.toLowerCase();
  const wanted = filter.value.toLowerCase();
  switch (filter.op) {
    case 'eq':
      return name === wanted;
    case 'prefix':
      return name.startsWith(wanted);
    case 'suffix':
      return name.endsWith(wanted);
    case 'contains':
      return name.includes(wanted);
  }
}
