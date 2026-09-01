import { useState } from "react";

export class Change<P> {
  index: number;
  prop: string;
  value: P;
}

export class Replace<T> {
  index: number;
  obj: T;
}

const useArrayState = <T>(init: T[] | (() => T[])): [T[], React.Dispatch<React.SetStateAction<T[]>>, <P>(changes: (Change<P> | Replace<T>)[]) => void] => {
  const [array, setArray] = useState<T[]>(init);

  const changeIndex = <P>(changes: (Change<P> | Replace<T>)[]) => {
    setArray(prev => {
      const items = [...prev];
      changes.forEach(change => {
        if ('prop' in change) {
          const { index, prop, value } = change;
          const item = { ...items[index] };
          item[prop] = value;
          items[index] = item;
          return;
        }

        items[change.index] = change.obj;
      });

      return items;
    });
  }

  return [array, setArray, changeIndex];
}

export default useArrayState;