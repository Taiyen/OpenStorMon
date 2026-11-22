jest.mock('../../metrics/MetricsWrapper', () => ({
  MetricsWrapper: { findClassKey: jest.fn(), getSubsystemDefinition: jest.fn() },
}));

import type { IDefaultSubsystem } from '@xormon/service/metrics/Classes';
import {
  keysOnNgItemSurfaces,
  lookupGeneratedScope,
  visibleKeysFromScope,
  wantsUiView,
} from './ui-visible-properties';

describe('ui-visible-properties', () => {
  it('ui view is only the full card — a spoken column or * keeps the store filter', () => {
    expect(wantsUiView({ uiVisible: true })).toBe(true);
    expect(wantsUiView({ view: 'ui' })).toBe(true);
    expect(wantsUiView({ typed: true })).toBe(false);
    expect(wantsUiView({ uiVisible: true, properties: ['ip_address'] })).toBe(false);
    expect(wantsUiView({ view: 'ui', properties: '*' })).toBe(false);
    expect(wantsUiView({ view: 'all' })).toBe(false);
  });

  it('generated scope: defined visible is the shown set; anything else is unrestricted', () => {
    expect(visibleKeysFromScope({ status: 'defined', visible: ['model', 'name'] })).toEqual(['model', 'name']);
    expect(visibleKeysFromScope({ status: 'no_ui_definition_found', visible: [] })).toBeNull();
    expect(visibleKeysFromScope({ status: 'defined', visible: [] })).toBeNull();
    expect(visibleKeysFromScope(undefined)).toBeNull();
    expect(lookupGeneratedScope(
      { 'tape/ibmts4500/device': { status: 'defined', visible: ['model'] } },
      'tape', 'ibmts4500', 'device',
    )?.visible).toEqual(['model']);
  });

  it('NG item surfaces are the key arrays on the grain — street is not invented and not listed', () => {
    const def = {
      autoConfiguration: ['name'],
      overview: {
        sections: {
          configuration: {
            'Library Information': { keys: ['model', 'name', 'serialNumber'] },
          },
        },
      },
      views: { table: { keys: ['firmwareVersion'] } },
      configuration: {
        model: { label: 'Model' },
        street: { label: 'Street' },
      },
    } as IDefaultSubsystem;
    expect(keysOnNgItemSurfaces(def)).toEqual(['name', 'model', 'serialNumber', 'firmwareVersion']);
    expect(keysOnNgItemSurfaces(undefined)).toEqual([]);
  });
});
