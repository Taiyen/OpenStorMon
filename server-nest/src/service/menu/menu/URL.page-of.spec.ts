jest.mock('@xormon/config/dataSource', () => ({ getDataSource: () => ({ getRepository: () => ({}) }) }));
jest.mock('@entity/objectItem.entity', () => ({ ObjectItem: class ObjectItem {} }));
jest.mock('@entity/user.entity', () => ({ User: class User {} }));

import { readFileSync } from 'fs';
import { resolve } from 'path';
import type { ObjectItem } from '@entity/objectItem.entity';
import { isClassTypeNav, uiPathOf } from '@dto/ui-path';
import { URL } from './URL';

type Case = {
  what: string;
  class: string;
  hw_type: string;
  subsystem: string;
  item_id: string;
  page: { hw_type: string; page: string; item_id: string } | null;
  ui_path: string | null;
};

const VM_ID = '50000000-1000-2000-3000-14b48a004000';
const ESXI_ID = 'vmware_14b48a3e-0000-0000-0000-000000000001_esxi_host-1';
const VCENTER_ID = 'vmware_8d67b8ff-0000-0000-0000-000000000001';
const ESXI_VM_ID = 'vmware_14b48a3e-0000-0000-0000-000000000001_esxi_host-1_vm_5000c1a2-aaaa-bbbb-cccc-000000000042';

// Expected values mirror what the UI's own menu produces for the same item.
const CASES: Case[] = [
  {
    what: 'a VMware VM opens on its own page',
    class: 'virtualization', hw_type: 'vmware', subsystem: 'vm', item_id: VM_ID,
    page: { hw_type: 'vmware', page: 'vm', item_id: VM_ID },
    ui_path: `/virtualization/vmware/vm?item_id=${VM_ID}`,
  },
  {
    what: 'an ESXi host opens on esxi-cpu, not on "esxi"',
    class: 'virtualization', hw_type: 'vmware', subsystem: 'esxi', item_id: ESXI_ID,
    page: { hw_type: 'vmware', page: 'esxi-cpu', item_id: ESXI_ID },
    ui_path: `/virtualization/vmware/esxi-cpu?item_id=${ESXI_ID}`,
  },
  {
    what: 'a vCenter opens on vcenter-totals',
    class: 'virtualization', hw_type: 'vmware', subsystem: 'vcenter', item_id: VCENTER_ID,
    page: { hw_type: 'vmware', page: 'vcenter-totals', item_id: VCENTER_ID },
    ui_path: `/virtualization/vmware/vcenter-totals?item_id=${VCENTER_ID}`,
  },
  {
    what: 'an ESXi-side VM opens on the VM page under the id after the last _vm_',
    class: 'virtualization', hw_type: 'vmware', subsystem: 'esxi_vm', item_id: ESXI_VM_ID,
    page: { hw_type: 'vmware', page: 'vm', item_id: '5000c1a2-aaaa-bbbb-cccc-000000000042' },
    ui_path: '/virtualization/vmware/vm?item_id=5000c1a2-aaaa-bbbb-cccc-000000000042',
  },
  {
    what: 'a storage volume opens in the storage type tree',
    class: 'storage', hw_type: 'ds8k', subsystem: 'volume', item_id: 'ds8k_vol_1030',
    page: { hw_type: 'ds8k', page: 'volume', item_id: 'ds8k_vol_1030' },
    ui_path: '/storage/type/ds8k/volume?item_id=ds8k_vol_1030',
  },
  {
    what: 'a storage device opens on its device page in the type tree',
    class: 'storage', hw_type: 'ds8k', subsystem: 'device', item_id: 'ds8k_dev_1',
    page: { hw_type: 'ds8k', page: 'device', item_id: 'ds8k_dev_1' },
    ui_path: '/storage/type/ds8k/device?item_id=ds8k_dev_1',
  },
  {
    what: 'a SAN switch opens on its Totals page under /type',
    class: 'san', hw_type: 'sanbrcd', subsystem: 'device', item_id: 'sanbrcd_sw_1',
    page: { hw_type: 'sanbrcd', page: 'device-totals', item_id: 'sanbrcd_sw_1' },
    ui_path: '/san/type/sanbrcd/device-totals?item_id=sanbrcd_sw_1',
  },
  {
    what: 'a LAN switch opens on its Totals page under /type',
    class: 'lan', hw_type: 'lancisco', subsystem: 'device', item_id: 'lancisco_sw_1',
    page: { hw_type: 'lancisco', page: 'device-totals', item_id: 'lancisco_sw_1' },
    ui_path: '/lan/type/lancisco/device-totals?item_id=lancisco_sw_1',
  },
  {
    what: 'a Morpheus cloud opens on its clusters folder',
    class: 'cloud', hw_type: 'morpheus', subsystem: 'cloud', item_id: 'morpheus_c1',
    page: { hw_type: 'morpheus', page: 'clusters-totals', item_id: 'morpheus_c1_clusters' },
    ui_path: '/cloud/morpheus/clusters-totals?item_id=morpheus_c1_clusters',
  },
  {
    what: 'a VMware datastore-VM pair has no page (withoutUrl)',
    class: 'virtualization', hw_type: 'vmware', subsystem: 'datastore_vm', item_id: 'vmware_x_datastore_vm_y',
    page: null,
    ui_path: null,
  },
  {
    what: 'a Linux file system has no page (withoutUrl)',
    class: 'virtualization', hw_type: 'linux', subsystem: 'fs', item_id: 'linux_fs_1',
    page: null,
    ui_path: null,
  },
  {
    what: 'a Synology system total has no detail page (withoutUrl)',
    class: 'storage', hw_type: 'synology', subsystem: 'system', item_id: 'synology_system_total',
    page: null,
    ui_path: null,
  },
  {
    // transform table has an empty slug here, but checkTransform skips empty entries so Db2BufferpoolPage still applies
    what: 'a DB2 buffer pool opens on its own page despite the empty transform entry',
    class: 'database', hw_type: 'db2', subsystem: 'bufferpool', item_id: 'db2_bp_1',
    page: { hw_type: 'db2', page: 'bufferpool', item_id: 'db2_bp_1' },
    ui_path: '/database/db2/bufferpool?item_id=db2_bp_1',
  },
];

// Classes by platform, as the hw_types table has them.
const CLASS_OF: Record<string, string> = {
  vmware: 'virtualization', linux: 'virtualization', power: 'virtualization', ds8k: 'storage',
  sanbrcd: 'san', lancisco: 'lan', morpheus: 'cloud', db2: 'database',
};
const classOf = (hwType: string) => CLASS_OF[hwType];

describe('URL.pageOf', () => {
  it.each(CASES)('$what', (c) => {
    expect(URL.pageOf(c.hw_type, c.subsystem, c.item_id)).toEqual(c.page);
  });

  it('gives no page when a part of the identity is missing', () => {
    expect(URL.pageOf('', 'vm', VM_ID)).toBeNull();
    expect(URL.pageOf('vmware', '', VM_ID)).toBeNull();
    expect(URL.pageOf('vmware', 'vm', '')).toBeNull();
    expect(URL.pageOf(undefined, undefined, undefined)).toBeNull();
  });

  it('a POWER agent without an HMC opens on the standalone agent page of power', () => {
    expect(URL.pageOf('linux', 'linux', 'nohmc_host7')).toEqual({ hw_type: 'power', page: 'agentstandalone', item_id: 'nohmc_host7' });
  });

  it('an ordinary Linux agent keeps its own platform and page', () => {
    expect(URL.pageOf('linux', 'linux', 'linux_host7')).toEqual({ hw_type: 'linux', page: 'linux', item_id: 'linux_host7' });
  });

  it('a Morpheus cloud id that already names its clusters folder is not extended twice', () => {
    expect(URL.pageOf('morpheus', 'cloud', 'morpheus_c1_clusters')?.item_id).toBe('morpheus_c1_clusters');
  });
});

describe('URL.uiLinkOf', () => {
  it.each(CASES)('$what', (c) => {
    const link = URL.uiLinkOf({ class: c.class, hw_type: c.hw_type, subsystem: c.subsystem, item_id: c.item_id }, classOf);
    expect(link?.ui_path ?? null).toBe(c.ui_path);
  });

  it('never changes the item it is given', () => {
    for (const c of CASES) {
      const item = Object.freeze({ class: c.class, hw_type: c.hw_type, subsystem: c.subsystem, item_id: c.item_id });
      const before = { ...item };
      URL.uiLinkOf(item, classOf);
      URL.pageOf(item.hw_type, item.subsystem, item.item_id);
      expect(item).toEqual(before);
    }
  });

  it('a page that moves to another platform takes that platform\'s class', () => {
    const link = URL.uiLinkOf({ class: 'virtualization', hw_type: 'linux', subsystem: 'linux', item_id: 'nohmc_host7' }, classOf);
    expect(link).toEqual({
      hw_type: 'power', page: 'agentstandalone', item_id: 'nohmc_host7', class: 'virtualization',
      ui_path: '/virtualization/power/agentstandalone?item_id=nohmc_host7',
    });
  });

  it('without a way to learn that class there is no link, not one built on the item\'s own class', () => {
    expect(URL.uiLinkOf({ class: 'virtualization', hw_type: 'linux', subsystem: 'linux', item_id: 'nohmc_host7' })).toBeNull();
  });

  it('an item without a class borrows its platform\'s class; unknown class means no link', () => {
    expect(URL.uiLinkOf({ hw_type: 'vmware', subsystem: 'vm', item_id: VM_ID }, classOf)?.ui_path)
      .toBe(`/virtualization/vmware/vm?item_id=${VM_ID}`);
    expect(URL.uiLinkOf({ hw_type: 'vmware', subsystem: 'vm', item_id: VM_ID })).toBeNull();
  });

  it('every path fits one of the UI item routes, read from the UI router itself', () => {
    const routes = readFileSync(resolve(__dirname, '../../../../../ui-react/src/data/Routes.ts'), 'utf8');
    const patternOf = (name: string) => {
      const at = routes.indexOf(`${name} = '`);
      expect(at).toBeGreaterThan(-1);
      const start = at + name.length + 4;
      return routes.slice(start, routes.indexOf("'", start));
    };
    const patterns = [patternOf('MATCH_CLASS_TYPE_ITEM'), patternOf('MATCH_TYPE')];
    const fits = (path: string, pattern: string) => {
      const got = path.split('?')[0].split('/');
      const want = pattern.split('/');
      return got.length === want.length && want.every((part, i) => (part.startsWith(':') ? got[i] !== '' : part === got[i]));
    };
    for (const c of CASES.filter((one) => one.ui_path)) {
      const path = URL.uiLinkOf({ class: c.class, hw_type: c.hw_type, subsystem: c.subsystem, item_id: c.item_id }, classOf).ui_path;
      expect(patterns.some((pattern) => fits(path, pattern))).toBe(true);
    }
  });
});

describe('uiPathOf', () => {
  it('lays SAN, LAN, Tape and Storage out under /type and the rest without it', () => {
    expect(uiPathOf('san', 'sanbrcd', 'sanport-data', 'x')).toBe('/san/type/sanbrcd/sanport-data?item_id=x');
    expect(uiPathOf('lan', 'lancisco', 'data', 'x')).toBe('/lan/type/lancisco/data?item_id=x');
    expect(uiPathOf('tape', 'ibmts4500', 'device', 'x')).toBe('/tape/type/ibmts4500/device?item_id=x');
    expect(uiPathOf('storage', 'ds8k', 'volume', 'x')).toBe('/storage/type/ds8k/volume?item_id=x');
    expect(uiPathOf('virtualization', 'proxmox', 'node', 'x')).toBe('/virtualization/proxmox/node?item_id=x');
  });

  it('a missing part gives no path rather than a half-built one', () => {
    expect(uiPathOf('', 'vmware', 'vm', 'x')).toBeNull();
    expect(uiPathOf('virtualization', 'vmware', '', 'x')).toBeNull();
    expect(uiPathOf('virtualization', 'vmware', 'vm', '')).toBeNull();
  });

  it('the /type rule is the UI\'s: storage is not a type-tree class there, it only falls back to it', () => {
    expect(['san', 'lan', 'tape'].every(isClassTypeNav)).toBe(true);
    expect(['storage', 'virtualization', 'database', 'cloud'].some(isClassTypeNav)).toBe(false);
  });
});

describe('generateFromObject is unchanged and agrees with pageOf', () => {
  // mirrors the menu's own link format, to compare against pageOf
  const menuUrl = (page: { hw_type: string; page: string; item_id: string }) =>
    `/api/menu/v1/page/${page.hw_type}/${page.page}?item_id=${page.item_id}`;

  it.each(CASES.filter((c) => c.page))('$what', (c) => {
    const item = { item_id: c.item_id, hw_type: c.hw_type, subsystem: c.subsystem } as ObjectItem;
    expect(new URL().generateFromObject(item)).toBe(menuUrl(URL.pageOf(c.hw_type, c.subsystem, c.item_id)));
  });

  it('agrees for a POWER agent without an HMC too', () => {
    const item = { item_id: 'nohmc_host7', hw_type: 'linux', subsystem: 'linux' } as ObjectItem;
    expect(new URL().generateFromObject(item)).toBe(menuUrl(URL.pageOf('linux', 'linux', 'nohmc_host7')));
  });

  it('still returns null for a kind listed in withoutUrl', () => {
    const item = { item_id: 'vmware_x_datastore_vm_y', hw_type: 'vmware', subsystem: 'datastore_vm' } as ObjectItem;
    expect(new URL().generateFromObject(item)).toBeNull();
  });

  it('drops the Synology system item link and keeps the totals page', () => {
    const item = { item_id: 'synology_system_total', hw_type: 'synology', subsystem: 'system' } as ObjectItem;
    expect(new URL().generateFromObject(item)).toBeNull();
    expect(URL.generate('synology', 'system-io', 'device-1')).toBe('/api/menu/v1/page/synology/system-io?item_id=device-1');
  });
});
