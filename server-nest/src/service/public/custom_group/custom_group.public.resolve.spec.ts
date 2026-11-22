import { HttpStatus } from '@nestjs/common';
import { XormonException } from '../../../exception/xormon.exception';
import {
  CustomGroupVisibilityRow,
  isCustomGroupUuid,
  isCustomGroupVisible,
  matchVisibleByLabel,
  pickUniqueVisibleByLabel,
  toPublicCustomGroupCandidate,
  toPublicCustomGroupCard,
} from './custom_group.public.resolve';

function row(partial: Partial<CustomGroupVisibilityRow> & { custom_group_id: string; label: string }): CustomGroupVisibilityRow {
  return {
    class: 'storage',
    hw_type: 'san',
    subsystem: 'port',
    ...partial,
  };
}

describe('custom group public resolve', () => {
  it('treats a UUID path as an id, not a label', () => {
    expect(isCustomGroupUuid('3d2c1b0a-9f8e-4d3c-8b7a-6c5d4e3f2a10')).toBe(true);
    expect(isCustomGroupUuid('test')).toBe(false);
    expect(isCustomGroupUuid('PW Merit CISCO prod ports')).toBe(false);
  });

  it('derives personal vs shared from group_id only', () => {
    const personal = row({
      custom_group_id: 'a',
      label: 'adminPowa',
      user_id: 7,
      group_id: null,
    });
    const sharedWithAuthor = row({
      custom_group_id: 'b',
      label: 'MajklovaSharedGroupa',
      user_id: 7,
      group_id: 3,
    });

    expect(isCustomGroupVisible(personal, 7, [])).toBe(true);
    expect(isCustomGroupVisible(personal, 8, [])).toBe(false);
    expect(isCustomGroupVisible(sharedWithAuthor, 7, [])).toBe(false);
    expect(isCustomGroupVisible(sharedWithAuthor, 7, [3])).toBe(true);
    expect(isCustomGroupVisible(sharedWithAuthor, 9, [3])).toBe(true);
    expect(toPublicCustomGroupCard(personal).shared).toBe(false);
    expect(toPublicCustomGroupCard(sharedWithAuthor).shared).toBe(true);
    expect(toPublicCustomGroupCandidate(row({
      custom_group_id: 'c',
      label: 'PW Merit CISCO prod ports',
      hw_type: null,
    })).hw_type).toBeNull();
  });

  it('list-by-label keeps every visible match', () => {
    const visible = [
      row({ custom_group_id: '1', label: 'test', class: 'virtualization', hw_type: 'power', subsystem: 'vm' }),
      row({ custom_group_id: '2', label: 'test', class: 'storage', hw_type: 'san', subsystem: 'volume' }),
      row({ custom_group_id: '3', label: 'adminPowa', class: 'virtualization', hw_type: 'power', subsystem: 'lpar' }),
    ];
    expect(matchVisibleByLabel(visible, 'test').map((g) => g.custom_group_id)).toEqual(['1', '2']);
  });

  it('label with no visible match is 404', () => {
    expect.assertions(2);
    try {
      pickUniqueVisibleByLabel([], 'missing');
    } catch (error) {
      expect(error).toBeInstanceOf(XormonException);
      expect((error as XormonException).getStatus()).toBe(HttpStatus.NOT_FOUND);
    }
  });

  it('one visible label match returns that group', () => {
    const only = row({ custom_group_id: 'cg-1', label: 'pk-power-lpar' });
    expect(pickUniqueVisibleByLabel([only], 'pk-power-lpar')).toBe(only);
  });

  it('two or more visible groups with the same label are 409 with candidates, never a silent pick', () => {
    const visible = [
      row({
        custom_group_id: 'personal-test',
        label: 'test',
        class: 'virtualization',
        hw_type: 'power',
        subsystem: 'vm',
        user_id: 1,
        group_id: null,
      }),
      row({
        custom_group_id: 'shared-test',
        label: 'test',
        class: 'storage',
        hw_type: 'san',
        subsystem: 'volume',
        user_id: 2,
        group_id: 4,
      }),
    ];

    expect.assertions(5);
    try {
      pickUniqueVisibleByLabel(visible, 'test');
    } catch (error) {
      expect(error).toBeInstanceOf(XormonException);
      expect((error as XormonException).getStatus()).toBe(HttpStatus.CONFLICT);
      const body = (error as XormonException).getResponse() as {
        statusCode: number;
        data: ReturnType<typeof toPublicCustomGroupCandidate>[];
      };
      expect(body.statusCode).toBe(HttpStatus.CONFLICT);
      expect(body.data).toEqual(visible.map(toPublicCustomGroupCandidate));
      expect(body.data.map((c) => c.custom_group_id)).toEqual(['personal-test', 'shared-test']);
    }
  });
});
