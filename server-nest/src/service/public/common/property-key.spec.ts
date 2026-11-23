import { HttpStatus } from '@nestjs/common';
import { XormonException } from '../../../exception/xormon.exception';
import { normalizePropertyKey, resolveKindKey, resolvePropertyKey, unknownPropertyError } from './property-key';

const VMWARE_NAMES = ['vCPU', 'powerState', 'Memory_size', 'hw_numCpuCores'];

function statusOf(call: () => unknown): number {
  try {
    call();
  } catch (error) {
    expect(error).toBeInstanceOf(XormonException);
    return (error as XormonException).getStatus();
  }
  throw new Error('expected a XormonException');
}

describe('property key resolution', () => {
  it('the normalised form drops case, underscores, dashes and spaces', () => {
    expect(normalizePropertyKey('power_state')).toBe('powerstate');
    expect(normalizePropertyKey('powerState')).toBe('powerstate');
    expect(normalizePropertyKey('Power State')).toBe('powerstate');
    expect(normalizePropertyKey('vCPU')).toBe('vcpu');
  });

  it('an exact stored name always wins over the normalised form', () => {
    expect(resolvePropertyKey('vCPU', VMWARE_NAMES)).toBe('vCPU');
    expect(resolvePropertyKey('powerState', VMWARE_NAMES)).toBe('powerState');
  });

  it('the ticket key finds the vendor name: vcpu to vCPU, power_state to powerState', () => {
    expect(resolvePropertyKey('vcpu', VMWARE_NAMES)).toBe('vCPU');
    expect(resolvePropertyKey('power_state', VMWARE_NAMES)).toBe('powerState');
    expect(resolvePropertyKey('memory size', VMWARE_NAMES)).toBe('Memory_size');
  });

  it('one kind keeps a key under its name, else under the one property NG labels so', () => {
    const vmware = { OS: { label: 'OS' }, powerState: { label: 'Power state' } };
    const xen = { host_os: { label: 'OS' }, power_state: { label: 'Power State' } };
    const cloud = { os_name: { label: 'OS Name' }, os_type: { label: 'OS Type' } };

    expect(resolveKindKey('os', vmware)).toBe('OS');
    expect(resolveKindKey('os', xen)).toBe('host_os');
    expect(resolveKindKey('OperatingSystemVersion', xen, ['OS'])).toBe('host_os');
    expect(resolveKindKey('os', cloud)).toBeNull();
    expect(resolveKindKey('os', { a: { label: 'OS' }, b: { label: 'OS' } })).toBeNull();
    expect(resolveKindKey('os', {})).toBeNull();
  });

  it('a key no name carries resolves to nothing, and the door says what the items do carry', () => {
    expect(resolvePropertyKey('no_such_key', VMWARE_NAMES)).toBeNull();

    const error = unknownPropertyError('no_such_key', VMWARE_NAMES);
    expect(error.getStatus()).toBe(HttpStatus.BAD_REQUEST);
    const body = error.getResponse() as { message: string; data: { available: string[]; available_total: number } };
    expect(body.message).toContain("Unknown property 'no_such_key'");
    expect(body.message).toContain('vCPU');
    expect(body.data.available_total).toBe(4);
  });

  it('a long list of names is cut to twenty and says how many more there are', () => {
    const many = Array.from({ length: 25 }, (_unused, index) => `prop_${index}`);
    const body = unknownPropertyError('ghost', many).getResponse() as {
      message: string;
      data: { available: string[]; available_total: number };
    };

    expect(body.data.available).toHaveLength(20);
    expect(body.data.available_total).toBe(25);
    expect(body.message).toContain('and 5 more');
  });

  it('two different names normalising alike are 400 naming both, never a silent pick', () => {
    expect(statusOf(() => resolvePropertyKey('power_state', ['powerState', 'power_state ', 'POWERSTATE']))).toBe(
      HttpStatus.BAD_REQUEST,
    );

    try {
      resolvePropertyKey('vcpu', ['vCPU', 'v_cpu']);
    } catch (error) {
      const body = (error as XormonException).getResponse() as { message: string; data: { candidates: string[] } };
      expect(body.data.candidates).toEqual(['vCPU', 'v_cpu']);
      expect(body.message).toContain('ambiguous');
    }
  });
});
