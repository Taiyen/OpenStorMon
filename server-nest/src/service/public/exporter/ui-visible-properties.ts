import * as fs from 'fs';
import * as path from 'path';
import type { IDefaultSubsystem } from '@xormon/service/metrics/Classes';
import { MetricsWrapper } from '../../metrics/MetricsWrapper';

// same shown keys as NG's ui-visibility.json; empty or unknown stays the whole store, not a closed set

type VisibilityNode = {
  status?: string;
  visible?: string[];
};

type VisibilityArtifact = {
  scopes: { [scope: string]: VisibilityNode };
};

export type UiViewRequest = {
  uiVisible?: boolean;
  view?: string;
  properties?: string[] | '*';
  typed?: boolean;
};

let artifactCache: VisibilityArtifact | null | undefined;

export function wantsUiView(body: UiViewRequest): boolean {
  // A spoken column or * is already a store filter. The card flag must not also strip it.
  if (Array.isArray(body.properties) || body.properties === '*') {
    return false;
  }
  return body.uiVisible === true || body.view === 'ui';
}

// Defined + keys = that set. Empty `visible` is unrestricted, not a blank card.
export function visibleKeysFromScope(node: VisibilityNode | undefined): string[] | null {
  if (!node || node.status !== 'defined') {
    return null;
  }
  const keys = (node.visible || []).filter((key) => typeof key === 'string' && key.length > 0);
  return keys.length > 0 ? keys : null;
}

// Shipped Nest without the generated file: the key arrays NG already wrote on the grain.
export function keysOnNgItemSurfaces(def: IDefaultSubsystem | undefined): string[] {
  if (!def) {
    return [];
  }
  const keys: string[] = [];
  const seen = new Set<string>();
  const add = (list: unknown) => {
    if (!Array.isArray(list)) {
      return;
    }
    for (const key of list) {
      if (typeof key === 'string' && key && !seen.has(key)) {
        seen.add(key);
        keys.push(key);
      }
    }
  };

  add(def.autoConfiguration);
  addOverviewSections(def.overview, add);
  const variants = def.overview?.variants;
  if (variants) {
    for (const name of Object.keys(variants)) {
      addOverviewSections(variants[name], add);
    }
  }
  if (def.views) {
    for (const name of Object.keys(def.views)) {
      add(def.views[name]?.keys);
    }
  }
  if (def.customTables) {
    for (const name of Object.keys(def.customTables)) {
      const props = def.customTables[name]?.properties;
      for (const entry of Array.isArray(props) ? props : props ? [props] : []) {
        if (entry && typeof entry === 'object') {
          add(Object.keys(entry));
        }
      }
    }
  }
  return keys;
}

function addOverviewSections(
  overview: IDefaultSubsystem['overview'] | undefined,
  add: (list: unknown) => void,
): void {
  const blocks = overview?.sections?.configuration;
  if (!blocks) {
    return;
  }
  for (const name of Object.keys(blocks)) {
    add(blocks[name]?.keys);
  }
}

export function lookupGeneratedScope(
  scopes: { [scope: string]: VisibilityNode },
  classKey: string,
  hwType: string,
  subsystem: string,
): VisibilityNode | undefined {
  return scopes[`${classKey}/${hwType}/${subsystem}`];
}

export async function resolveUiVisibleKeys(
  hwType: string,
  subsystem: string,
): Promise<Set<string> | null> {
  if (!hwType || !subsystem) {
    return null;
  }
  const classKey = await MetricsWrapper.findClassKey(hwType);
  const artifact = loadVisibilityArtifact();
  if (artifact && classKey) {
    return setOrNull(visibleKeysFromScope(lookupGeneratedScope(artifact.scopes, classKey, hwType, subsystem)));
  }
  if (artifact && !classKey) {
    const suffix = `/${hwType}/${subsystem}`;
    const match = Object.keys(artifact.scopes).find((scope) => scope.endsWith(suffix));
    if (match) {
      return setOrNull(visibleKeysFromScope(artifact.scopes[match]));
    }
    return null;
  }
  if (!classKey) {
    return null;
  }
  const keys = keysOnNgItemSurfaces(MetricsWrapper.getSubsystemDefinition(classKey, hwType, subsystem));
  return setOrNull(keys.length > 0 ? keys : null);
}

function setOrNull(keys: string[] | null): Set<string> | null {
  return keys && keys.length > 0 ? new Set(keys) : null;
}

function loadVisibilityArtifact(): VisibilityArtifact | null {
  if (artifactCache !== undefined) {
    return artifactCache;
  }
  for (const candidate of artifactPaths()) {
    if (!fs.existsSync(candidate)) {
      continue;
    }
    try {
      const raw = JSON.parse(fs.readFileSync(candidate, 'utf8')) as { scopes?: { [scope: string]: VisibilityNode } };
      artifactCache = { scopes: raw.scopes || {} };
      return artifactCache;
    } catch {
      continue;
    }
  }
  artifactCache = null;
  return null;
}

function artifactPaths(): string[] {
  const named = (process.env.XBOT_UI_VISIBILITY || '').trim();
  const out: string[] = [];
  if (named) {
    out.push(path.resolve(named));
  }
  const relative = path.join('src', 'service', 'pyxbot', 'data', 'ui-visibility.json');
  out.push(path.resolve(process.cwd(), relative));
  let dir = __dirname;
  for (let i = 0; i < 8; i += 1) {
    out.push(path.join(dir, relative));
    const parent = path.dirname(dir);
    if (parent === dir) {
      break;
    }
    dir = parent;
  }
  return out;
}
