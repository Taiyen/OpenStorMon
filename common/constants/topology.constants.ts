export const Mode = {
  CHILD: "child",
  PARENT: "parent",
  CUSTOM: "custom",
} as const;

export type TMode = typeof Mode[keyof typeof Mode];

export const LEAF_TYPE = 'child' as const;
