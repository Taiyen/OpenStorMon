/**
 * Bounds how many `fn` calls run at once. Same call shape as the `p-limit` package
 * (`const limit = limitConcurrency(5); await Promise.all(items.map(i => limit(() => work(i))))`),
 * implemented locally to avoid adding a dependency for it.
 */
export function limitConcurrency(concurrency: number): <T>(fn: () => Promise<T>) => Promise<T> {
  let active = 0;
  const queue: (() => void)[] = [];

  const next = () => {
    if (active >= concurrency || queue.length === 0) {
      return;
    }
    active++;
    const run = queue.shift();
    run();
  };

  return function limit<T>(fn: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      queue.push(() => {
        fn()
          .then(resolve, reject)
          .finally(() => {
            active--;
            next();
          });
      });
      next();
    });
  };
}
