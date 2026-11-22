import { Dimensions } from "@parts/topology/svg/component/Edge";
import { Child, GroupChildren, hasChildren, hasGroups, isPort, SizedObject } from "./types";
import { calculateNodeSize } from "@parts/topology/svg/Helper";
import { BentsHistory, calculateBent } from "@parts/topology/EdgesWrapper";
import { EdgeMap, NodeSize, Section } from "./types";

export function getCalcSizer(defaultDimensions: Dimensions, type2section: Record<string, Section>) {
  const { height: baseHeight, width: baseWidth } = defaultDimensions;
  const calcNodeSize = calculateNodeSize(baseHeight, baseWidth);
  const sectionSizes = new Map<string, ReturnType<typeof getSectionSize>>();
  const sectionSizeOf = (type: string) => {
    if (!sectionSizes.has(type))
      sectionSizes.set(type, getSectionSize(type2section[type].source.edges, defaultDimensions));

    return sectionSizes.get(type);
  };

  const firstDeviceY = (node: SizedObject): number => {
    if (node.compType === 'device')
      return node.y;

    if ('children' in node)
      return Math.min(...node.children.map(firstDeviceY), Infinity);

    return Infinity;
  };

  const shiftSubtreeY = (node: SizedObject, delta: number): void => {
    node.y += delta;
    if ('children' in node)
      node.children.forEach(child => shiftSubtreeY(child, delta));
  };

  function calcSize(obj: Child | GroupChildren, x: number, y: number): SizedObject {
    if (isPort(obj)) {
      const size = calcNodeSize(obj.connectionPoints);
      return {
        ...obj,
        ...size,
        x,
        y
      };
    }

    const { hideBorder, hideLabel } = obj;
    const newChildren = [];
    const size: NodeSize = { height: 0, width: 0 };
    if (hasGroups(obj)) {
      const { groups: _, ...rest } = obj;
      let xAxios = x;
      let yAxios = y;

      const groupsHeight: number[] = [];
      obj.groups.forEach((group, indx) => {
        if (!hideBorder && !indx) {
          size.width += baseHeight;
          xAxios += baseHeight;
        }

        if (!hideLabel && !indx) {
          yAxios += baseHeight;
          size.height += baseHeight;
        }

        const yAxiosCalc = hasChildren(group) && isPort(group.children[0]) ? yAxios + baseHeight : yAxios;
        const newChild = calcSize(group, xAxios, yAxiosCalc);
        newChildren.push(newChild);
        groupsHeight.push(newChild.height);
        size.width += newChild.width;
        xAxios += newChild.width;

        if (type2section[group.type]) {
          const { sectionSize, center } = sectionSizeOf(group.type);
          type2section[group.type].spaceBetween = sectionSize;
          type2section[group.type].center = center;
          size.width += sectionSize;
          xAxios += sectionSize;
        }
      });

      if (newChildren.length > 1) {
        const firstDeviceYs = newChildren.map(firstDeviceY);
        const maxFirstDeviceY = Math.max(...firstDeviceYs.filter(Number.isFinite));
        if (Number.isFinite(maxFirstDeviceY)) {
          newChildren.forEach((child, indx) => {
            const colYOffset = maxFirstDeviceY - firstDeviceYs[indx];
            if (colYOffset <= 0)
              return;

            shiftSubtreeY(child, colYOffset);
            groupsHeight[indx] += colYOffset;
          });
        }
      }

      let maxHeight = Math.max(...groupsHeight);
      if (!hideBorder) {
        size.width += baseHeight;
        maxHeight += baseHeight;
      }

      maxHeight += baseHeight;

      return {
        ...rest,
        compType: 'group',
        x,
        y,
        children: newChildren,
        width: size.width,
        height: maxHeight
      };
    }

    if (hasChildren(obj)) {
      // device
      if (isPort(obj.children[0])) {
        let yAxios = baseHeight;
        size.width = baseWidth;
        size.height += baseHeight;
        obj.children.forEach(child => {
          const newChild = calcSize(child, x, yAxios);
          yAxios += newChild.height;
          newChildren.push(newChild);
          size.height += newChild.height;
        });

        return {
          ...obj,
          children: newChildren,
          compType: 'device',
          ...size,
          x,
          y
        };
      }

      // other
      let yAxios = y;
      let xAxios = x;
      if (!hideBorder) {
        xAxios += baseHeight;
        size.height += baseHeight;
      }

      if (!hideLabel) {
        yAxios += baseHeight;
        size.height += baseHeight;
      }

      obj.children.forEach((child, indx) => {
        if (indx || !indx && !hideBorder && !hasGroups(child)) {
          if (hasGroups(child)) {
            yAxios += 2 * baseHeight;
            size.height += 2 * baseHeight;
          } else {
            yAxios += baseHeight;
            if (indx < obj.children.length - 1)
              size.height += baseHeight;
          }
        }

        const newChild = calcSize(child, xAxios, yAxios);
        yAxios += newChild.height;
        size.height += newChild.height;
        if (!child.hideBorder && hasChildren(child) && !isPort(child.children[0])) {
          yAxios += baseHeight;
          size.height += baseHeight;
        }

        if (!size.width)
          size.width = hideBorder ? newChild.width : 2 * baseHeight + newChild.width;

        newChildren.push(newChild);
      });

      return {
        ...obj,
        ...size,
        x,
        y,
        children: newChildren,
        compType: 'group',
      };
    }
  }

  return calcSize;
}

interface Label {
  label: string;
  bold: boolean;
}

// shortens a label to `max` characters using a middle ellipsis
function middleEllipsis(label: string, max: number) {
  if (label.length <= max)
    return label;

  let excess = label.length - max + 3; // three dots
  if (excess % 2)
    excess++;

  let startSlice = (label.length % 2) ? label.length / 2 - 1 : (label.length + 1) / 2 - 1;
  startSlice -= excess / 2;

  return label.slice(0, startSlice) + "..." + label.slice(startSlice + excess, label.length);
}

// hidden span used to measure the rendered pixel width of a label
export function createMeasureSpan() {
  const span = document.createElement("span");
  span.style.font = document.body.style.font;
  span.style.fontSize = fontSize + "px";
  span.style.height = 'auto';
  span.style.width = 'auto';
  span.style.position = 'absolute';
  span.style.whiteSpace = 'no-wrap';
  document.body.appendChild(span);
  return span;
}

function measureLabelWidth(span: HTMLSpanElement, label: string, bold: boolean) {
  span.textContent = label;
  span.style.fontWeight = bold ? 'bold' : 'normal';
  return span.offsetWidth;
}

// returns base width & height of node.
// The base width is derived only from ports and their direct parents (devices), because those are the labels rendered inside a baseWidth-sized box.
export function labelsSizing(data: GroupChildren[]): [data: GroupChildren[], width: number, height: number] {
  const labels: Label[] = [];
  function collectSizingLabels(obj: GroupChildren | Child) {
    if (isPort(obj)) {
      if (obj.label)
        labels.push({ label: obj.label, bold: false });
      return;
    }

    if (hasChildren(obj)) {
      // a node whose direct children are ports is a device; its box width equals baseWidth
      if (obj.children.length && isPort(obj.children[0]))
        labels.push({ label: obj.label, bold: true });

      obj.children.forEach(collectSizingLabels);
      return;
    }

    // wrapping group: skip its own label, recurse to reach devices/ports
    obj.groups.forEach(collectSizingLabels);
  }

  data.forEach(collectSizingLabels);
  const sorted = [...labels].sort((a, b) => b.label.length - a.label.length);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 !== 0 ? sorted[mid].label.length : (sorted[mid - 1].label.length + sorted[mid].label.length) / 2;
  let max = (40 < median * 2.5) ? 40 : median * 2.5;
  const MIN_LABEL_CHARACTERS = 24 as const;
  if (max < MIN_LABEL_CHARACTERS)
    max = MIN_LABEL_CHARACTERS;

  // Only ports and devices are shortened here. Wrapping groups keep their full label.
  const checkedLabels: Label[] = [];
  function checkLabel(obj: GroupChildren | Child) {
    if (isPort(obj)) {
      if (!obj.label)
        return obj;

      const newLabel = middleEllipsis(obj.label, max);
      checkedLabels.push({ label: newLabel, bold: false });
      return { ...obj, label: newLabel, longLabel: obj.label };
    }

    if (hasChildren(obj)) {
      const children = obj.children.map(ch => checkLabel(ch));
      if (obj.children.length && isPort(obj.children[0])) {
        const newLabel = middleEllipsis(obj.label, max);
        checkedLabels.push({ label: newLabel, bold: true });
        return { ...obj, longLabel: obj.label, label: newLabel, children };
      }

      return { ...obj, longLabel: obj.label, children };
    }

    const groups = obj.groups.map(g => checkLabel(g));
    return { ...obj, longLabel: obj.label, groups };
  }

  const checkedData = data.map(g => checkLabel(g));
  const span = createMeasureSpan();

  let maxWidth = 0;
  checkedLabels.forEach(label => {
    const width = measureLabelWidth(span, label.label, label.bold);
    if (width > maxWidth)
      maxWidth = width;
  });

  const width = maxWidth + fontSize; // + fontSize => left padding
  const height = Math.ceil(span.offsetHeight) * 1.1; // coefficient for bigger base height
  document.body.removeChild(span);
  return [checkedData, width, height % 2 ? height + 1 : height]; // edge connection point should be in the middle
}

// Post-layout pass: shortens each wrapping group's label to fit its own box width, which is only
export function shortenGroupLabels(node: SizedObject, span: HTMLSpanElement, level = 0) {
  if ('children' in node && Array.isArray(node.children))
    node.children.forEach(child => shortenGroupLabels(child, span, level + 1));

  // level 0 is the root, level 1 the main groups - those keep their full label
  if (level < 2 || node.compType !== 'group' || node.hideLabel || !node.label)
    return;

  const full = node.longLabel ?? node.label;
  const available = node.width - fontSize; // keep the label off the borders
  if (measureLabelWidth(span, full, true) <= available) {
    node.label = full;
    return;
  }

  // find the largest character count that still fits the group's box width
  let low = 3;
  let high = full.length;
  let best = middleEllipsis(full, low);
  while (low <= high) {
    const guess = (low + high) >> 1;
    const candidate = middleEllipsis(full, guess);
    if (measureLabelWidth(span, candidate, true) <= available) {
      best = candidate;
      low = guess + 1;
    } else {
      high = guess - 1;
    }
  }

  node.label = best;
}

export const setDefaultDimensions = (baseWidth: number, baseHeight: number, fSize = fontSize): Dimensions => ({
  width: baseWidth,
  height: baseHeight,
  fontSize: fSize,
  edgeGap: baseHeight,
  gapBetweenSides: baseHeight / 2,
  widthOfStartLine: baseHeight,
});

// Returns size between two columns. Excluding border box spaceis, spel
export function getSectionSize(edgesOrder: EdgeMap[], defaultDimensions: Dimensions) {
  const bents: BentsHistory = {
    left: [],
    right: [],
  };

  edgesOrder.forEach(order => {
    void calculateBent(bents, order, defaultDimensions);
  });

  let left: number, right: number;
  const leftBents = bents.left.map(l => l.bentNum);
  if (leftBents.length)
    left = Math.max(...leftBents) + 1;

  const rightBents = bents.right.map(l => l.bentNum);
  if (rightBents.length)
    right = Math.max(...rightBents) + 1;

  if (!right)
    right = 0;

  if (!left)
    left = 0;

  let bentsNum = left + right;
  if (bentsNum)
    bentsNum++;

  const sectionSize = (bentsNum || 1) * defaultDimensions.edgeGap;
  let center = left * defaultDimensions.edgeGap + defaultDimensions.edgeGap / 2 || defaultDimensions.edgeGap * 1.5;
  if (!bentsNum)
    center = defaultDimensions.edgeGap / 2;

  return { sectionSize, center };
}

const fontSize = (function () {
  const select = document.querySelector('body');
  const style = getComputedStyle(select);
  const sizeText = style.getPropertyValue('font-size');
  const size = sizeText.replace(/\D/g, "");
  if (size)
    return +size;

  return 12; // safety brake, no particular reason for 12
})();
