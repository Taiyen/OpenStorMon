// Checks the DB conditions directly: the sweep must never touch a permanent key, a lookup never another user's.
const mockRepository = {
  findOne: jest.fn(),
  update: jest.fn(),
  delete: jest.fn(),
  count: jest.fn(),
};

jest.mock('../../../config/dataSource', () => ({
  getDataSource: () => ({ getRepository: () => mockRepository }),
}));
jest.mock('@entity/user.entity', () => ({ User: class User {} }), { virtual: true });
jest.mock('@entity/userApiKey.entity', () => ({ UserApiKey: class UserApiKey {} }), { virtual: true });
jest.mock('../../users/User', () => ({ User: {} }));

import { LessThan, Like, MoreThan } from 'typeorm';
import { ApiKey } from '../../public/ApiKey';

const NOW = new Date('2026-09-24T20:00:00.000Z');
const LABEL = 'xbot chat · 3f2b8c1e-7a9d-4e21-8b6f-2d4c9e0a1b33';
const KEY = '0123456789abcdef0123456789abcdef';

describe('ApiKey temporary keys', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'queueMicrotask'] });
    mockRepository.findOne.mockReset().mockResolvedValue(null);
    mockRepository.update.mockReset().mockResolvedValue({ affected: 1 });
    mockRepository.delete.mockReset().mockResolvedValue({ affected: 2 });
    mockRepository.count.mockReset().mockResolvedValue(3);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('looks up only a still valid temporary key of this user with exactly this label', async () => {
    const found = { api_key: KEY };
    mockRepository.findOne.mockResolvedValue(found);

    await expect(ApiKey.findTemporary(7, LABEL)).resolves.toBe(found);

    expect(mockRepository.findOne).toHaveBeenCalledWith({
      where: { user_id: 7, label: LABEL, isTemporary: true, expiration: MoreThan(NOW.toISOString()) },
      order: { expiration: 'DESC' },
    });
  });

  it('does not look anything up without a user or a label', async () => {
    await expect(ApiKey.findTemporary(7, '')).resolves.toBeNull();
    await expect(ApiKey.findTemporary(undefined as unknown as number, LABEL)).resolves.toBeNull();
    await expect(ApiKey.findTemporary(0, LABEL)).resolves.toBeNull();

    expect(mockRepository.findOne).not.toHaveBeenCalled();
  });

  it('moves the expiry of one temporary key and of nothing else', async () => {
    const expiration = NOW.getTime() / 1000 + 3600;

    await ApiKey.extendTemporary(7, KEY, expiration);

    expect(mockRepository.update).toHaveBeenCalledWith(
      { user_id: 7, api_key: KEY, isTemporary: true },
      { expiration: '2026-09-24T21:00:00.000Z' },
    );
  });

  it('does not move any expiry without a key', async () => {
    await ApiKey.extendTemporary(7, '', NOW.getTime() / 1000 + 3600);

    expect(mockRepository.update).not.toHaveBeenCalled();
  });

  it('deletes only this user\'s temporary keys with this label', async () => {
    await expect(ApiKey.deleteTemporary(7, LABEL)).resolves.toBe(2);

    expect(mockRepository.delete).toHaveBeenCalledWith({ user_id: 7, label: LABEL, isTemporary: true });
  });

  it('deletes nothing without a user or a label (an empty condition would widen the delete)', async () => {
    await expect(ApiKey.deleteTemporary(7, undefined as unknown as string)).resolves.toBe(0);
    await expect(ApiKey.deleteTemporary(-1, LABEL)).resolves.toBe(0);

    expect(mockRepository.delete).not.toHaveBeenCalled();
  });

  it('sweeps temporary keys that have expired, and no permanent key', async () => {
    await expect(ApiKey.deleteExpiredTemporary()).resolves.toBe(2);

    expect(mockRepository.delete).toHaveBeenCalledTimes(1);
    expect(mockRepository.delete).toHaveBeenCalledWith({ isTemporary: true, expiration: LessThan(NOW.toISOString()) });
  });

  it('reports zero when the database does not say how many went', async () => {
    mockRepository.delete.mockResolvedValue({});

    await expect(ApiKey.deleteExpiredTemporary()).resolves.toBe(0);
  });

  it('counts only this user\'s still valid temporary keys whose label starts with the prefix, in one query', async () => {
    await expect(ApiKey.countTemporary(7, 'xbot chat · ')).resolves.toBe(3);

    expect(mockRepository.count).toHaveBeenCalledTimes(1);
    expect(mockRepository.count).toHaveBeenCalledWith({
      where: { user_id: 7, label: Like('xbot chat · %'), isTemporary: true, expiration: MoreThan(NOW.toISOString()) },
    });
  });

  it('takes the prefix literally: the LIKE wildcards and the escape character in it match only themselves', async () => {
    await ApiKey.countTemporary(7, 'a_b%c\\');

    expect(mockRepository.count).toHaveBeenCalledWith({
      where: { user_id: 7, label: Like('a\\_b\\%c\\\\%'), isTemporary: true, expiration: MoreThan(NOW.toISOString()) },
    });
  });

  it('counts nothing without a user or a prefix (an empty prefix would count every temporary key)', async () => {
    await expect(ApiKey.countTemporary(7, '')).resolves.toBe(0);
    await expect(ApiKey.countTemporary(0, 'xbot chat · ')).resolves.toBe(0);

    expect(mockRepository.count).not.toHaveBeenCalled();
  });
});
