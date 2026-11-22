import { describe, expect, it } from 'vitest';
import { Deferred, DEFERRED_STATUS } from './Deferred';

describe('Deferred', () => {
  it('starts unsettled', () => {
    const d = new Deferred<number>();
    expect(d.status).toBeNull();
  });

  it('resolves its promise and reports the status', async () => {
    const d = new Deferred<number>();
    expect(d.resolve(42)).toBe(42);
    await expect(d.promise).resolves.toBe(42);
    expect(d.status).toBe(DEFERRED_STATUS.resolved);
  });

  it('rejects with an Error wrapping the reason', async () => {
    const d = new Deferred<number>();
    d.reject('boom');
    await expect(d.promise).rejects.toThrow('boom');
    expect(d.status).toBe(DEFERRED_STATUS.rejected);
  });

  it('passes an Error reason through unchanged', async () => {
    const d = new Deferred<number>();
    const reason = new RangeError('the range has left the building');
    d.reject(reason);
    await expect(d.promise).rejects.toBe(reason);
  });

  it('ignores reset while still pending', () => {
    const d = new Deferred<number>();
    const promise = d.promise;
    d.reset();
    expect(d.promise).toBe(promise);
  });

  it('hands out a fresh promise after settling', async () => {
    const d = new Deferred<number>();
    const first = d.promise;
    d.resolve(1);
    await first;
    d.reset();
    expect(d.promise).not.toBe(first);
    expect(d.status).toBeNull();
    d.resolve(2);
    await expect(d.promise).resolves.toBe(2);
  });
});
