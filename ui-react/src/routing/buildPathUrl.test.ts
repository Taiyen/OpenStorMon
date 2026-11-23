import { ClassKey } from '@const/class.constants';
import { API_URL } from "src/data/Api";
import { RoutePath } from 'src/data/Routes';
import { describe, expect, it, vi } from 'vitest';
import { buildPathUrl, GROUP_CONFIGURATION, PathUrlContext, PathUrlDeps, SGROUP_ID_PARAM } from './buildPathUrl';

const MENU = API_URL.MENU + RoutePath.GET_PATH;
const SGROUP = MENU + RoutePath.SGROUP;
const groupId = '42';

/** Stub deps: no menu loaded, no domain endpoint, unless a test says otherwise. */
function deps(over: Partial<PathUrlDeps> = {}): PathUrlDeps {
  return {
    storageDeviceHwTypePath: p => p,
    navDomainPathUrl: () => undefined,
    ...over,
  };
}

const typeOrDevicePath = '/ibmsvc';
const itemSearch = '/item1';

function ctx(over: Partial<PathUrlContext> = {}): PathUrlContext {
  return {
    clsPath: RoutePath.STORAGE,
    allType: null,
    groupId: null,
    typeOrDevicePath,
    itemSearch,
    ...over,
  };
}

describe('buildPathUrl', () => {
  it('lets a domain with its own endpoint short-circuit the whole build', () => {
    const navDomainPathUrl = vi.fn(() => '/api/dashboard/v1/menu/getpath/d1');
    const url = buildPathUrl(ctx({ clsPath: RoutePath.DASHBOARD, itemSearch: '/d1' }), deps({ navDomainPathUrl }));
    expect(url).toBe('/api/dashboard/v1/menu/getpath/d1');
    expect(navDomainPathUrl).toHaveBeenCalledWith(RoutePath.DASHBOARD, '/d1');
  });

  it('uses the type segment verbatim on a plain type route', () => {
    expect(buildPathUrl(ctx(), deps())).toBe(`${MENU}${typeOrDevicePath}${itemSearch}`);
  });

  it('omits the hw_type segment when the route carries no type', () => {
    expect(buildPathUrl(ctx({ typeOrDevicePath: null }), deps())).toBe(`${MENU}${itemSearch}`);
  });

  describe('hw_type segment', () => {
    it('maps a device title back to its hwType on the devices tree', () => {
      const storageDeviceHwTypePath = vi.fn(() => typeOrDevicePath);
      const url = buildPathUrl(
        ctx({ allType: RoutePath.DEVICE, typeOrDevicePath: '/SVC Cluster A' }),
        deps({ storageDeviceHwTypePath }),
      );
      expect(url).toBe(`${MENU}${typeOrDevicePath}${itemSearch}`);
      expect(storageDeviceHwTypePath).toHaveBeenCalledWith('/SVC Cluster A');
    });

    // Regression: isDevicesTree() covers GROUP too, so the groups tree resolves the device
    // hwType as well. An earlier `allType === GROUP -> ''` arm sat after it and was dead code.
    it('maps the device hwType on the groups tree as well', () => {
      const storageDeviceHwTypePath = vi.fn(() => typeOrDevicePath);
      const url = buildPathUrl(
        ctx({ allType: RoutePath.GROUP, typeOrDevicePath: '/SVC Cluster A' }),
        deps({ storageDeviceHwTypePath }),
      );
      expect(url).toBe(`${MENU}${typeOrDevicePath}${itemSearch}`);
      expect(storageDeviceHwTypePath).toHaveBeenCalledWith('/SVC Cluster A');
    });

    it('routes group configuration through the LAN handler', () => {
      const url = buildPathUrl(ctx({ itemSearch: GROUP_CONFIGURATION }), deps());
      expect(url).toBe(`${MENU}${RoutePath.LAN_CFG}${GROUP_CONFIGURATION}`);
    });

    it.each([ClassKey.VIRTUALIZATION, ClassKey.SERVERSP])(
      'keeps group configuration on /%s, which serves it itself',
      cls => {
        const url = buildPathUrl(
          ctx({ clsPath: ('/' + cls) as RoutePath, itemSearch: GROUP_CONFIGURATION }),
          deps(),
        );
        expect(url).toBe(`${MENU}${typeOrDevicePath}${GROUP_CONFIGURATION}`);
      },
    );

    it('does not treat a group configuration item carrying a query string as the LAN case', () => {
      const url = buildPathUrl(ctx({ itemSearch: `${GROUP_CONFIGURATION}?group_id=7` }), deps());
      expect(url).toBe(`${MENU}${typeOrDevicePath}${GROUP_CONFIGURATION}?group_id=7`);
    });
  });

  describe('server group', () => {
    it('addresses items of a group through the sgroup endpoint', () => {
      const url = buildPathUrl(ctx({ groupId }), deps());
      expect(url).toBe(`${SGROUP}${itemSearch}?${SGROUP_ID_PARAM}=${groupId}`);
    });

    // Regression: the group id used to be appended with a bare '&', so an item with no query
    // string of its own produced `/item1&sgroup_id=42` — express folds that into the :type
    // path param and never parses sgroup_id at all.
    it('opens the query string with ? and extends an existing one with &', () => {
      expect(buildPathUrl(ctx({ groupId }), deps())).toContain(`${itemSearch}?${SGROUP_ID_PARAM}=${groupId}`);
      expect(buildPathUrl(ctx({ groupId, itemSearch: itemSearch + '?item_id=7' }), deps()))
        .toBe(`${SGROUP}${itemSearch}?item_id=7&${SGROUP_ID_PARAM}=${groupId}`);
    });

    // Regression: groupId is a bare itemId. It used to be a '/'-prefixed path that the builder
    // stripped with substring(1), which silently ate the first character of a bare id.
    it('sends the group id verbatim, without stripping its first character', () => {
      const url = buildPathUrl(ctx({ groupId: 'sg-100' }), deps());
      expect(url).toContain(`${SGROUP_ID_PARAM}=sg-100`);
    });

    it('leaves the group id off when the item search already carries one', () => {
      const own = `${itemSearch}?${SGROUP_ID_PARAM}=${groupId}`;
      const url = buildPathUrl(ctx({ groupId, itemSearch: own }), deps());
      expect(url).toBe(SGROUP + own);
    });

    // A missing group must not fall back to the group of the selected item: the sgroup branch
    // is reserved for routes whose URL names a group. A dropped `|| GLOB.getGroup(...).itemId`
    // fallback only ever rescued an id that substring(1) had eaten, and would break this.
    it('ignores the group and resolves an hw_type when no group is selected', () => {
      expect(buildPathUrl(ctx({ groupId: null }), deps())).toBe(`${MENU}${typeOrDevicePath}${itemSearch}`);
    });

    it('takes precedence over the hw_type segment', () => {
      const storageDeviceHwTypePath = vi.fn(() => typeOrDevicePath);
      const url = buildPathUrl(
        ctx({ allType: RoutePath.DEVICE, groupId }),
        deps({ storageDeviceHwTypePath }),
      );
      expect(url).toBe(`${SGROUP}${itemSearch}?${SGROUP_ID_PARAM}=${groupId}`);
      expect(storageDeviceHwTypePath).not.toHaveBeenCalled();
    });
  });
});
