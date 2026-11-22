import { KeyboardEvent } from "react";
import { describe, expect, it, vi } from "vitest";
import { pressable } from "../agent/parts";

function key(name: string) {
  const preventDefault = vi.fn();
  return { event: { key: name, preventDefault } as unknown as KeyboardEvent, preventDefault };
}

describe("a part that acts on a click, from the keyboard", () => {
  it("is reached with Tab and pressed with Enter or Space", () => {
    const press = vi.fn();
    const props = pressable(press);
    expect(props.tabIndex).toBe(0);
    const enter = key("Enter");
    props.onKeyDown?.(enter.event);
    props.onKeyDown?.(key(" ").event);
    props.onKeyDown?.(key("a").event);
    expect(press).toHaveBeenCalledTimes(2);
    expect(enter.preventDefault).toHaveBeenCalled();
  });

  it("is left alone when it does not act", () => {
    expect(pressable(undefined)).toEqual({});
  });
});
