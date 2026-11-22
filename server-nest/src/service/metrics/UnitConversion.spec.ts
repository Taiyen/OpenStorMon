import { UNIT } from '@const/subsystemMetricsResponse.constants';
import { conversionFor, convertValue, familyNameOf, outputUnitOf, unitRefusal } from './UnitConversion';

describe('UnitConversion — the unit a human asked for', () => {
  it('reads the product spelling case-sensitively: B is bytes, b is bits', () => {
    expect(outputUnitOf('B/s')).toEqual({ word: 'B/s', unit: UNIT.bytes_per_second, prefix: null, shortcut: 'B/s' });
    expect(outputUnitOf('b/s')).toEqual({ word: 'b/s', unit: UNIT.bits_per_second, prefix: null, shortcut: 'b/s' });
    expect(outputUnitOf('GiB')).toEqual({ word: 'GiB', unit: UNIT.bytes, prefix: 'Gi', shortcut: 'GiB' });
    expect(outputUnitOf('Mb/s')).toEqual({ word: 'Mb/s', unit: UNIT.bits_per_second, prefix: 'M', shortcut: 'Mb/s' });
    expect(outputUnitOf('kW')).toEqual({ word: 'kW', unit: UNIT.watt, prefix: 'k', shortcut: 'kW' });
    expect(outputUnitOf('GHz')).toEqual({ word: 'GHz', unit: UNIT.hertz, prefix: 'G', shortcut: 'GHz' });
    expect(outputUnitOf('%').unit).toBe(UNIT.percent);
    expect(outputUnitOf('percent').shortcut).toBe('%');
  });

  it('a word the dictionary does not know is no unit at all (the door answers 400)', () => {
    expect(outputUnitOf('bananas')).toBeNull();
    expect(outputUnitOf('')).toBeNull();
    expect(outputUnitOf(undefined)).toBeNull();
    // The dictionary has no minute and no hour, so neither is invented here.
    expect(outputUnitOf('min')).toBeNull();
  });

  it('data rate: 11611.58 Mb/s is 1 451 447 500 B/s (bit to byte is 8, the M prefix is 1000)', () => {
    const output = outputUnitOf('B/s');
    const conversion = conversionFor(UNIT.bits_per_second, output);
    expect(convertValue(11_611_580_000, conversion)).toBe(1_451_447_500);
    expect(conversion.unit).toBe(UNIT.bytes_per_second);
    expect(conversion.shortcut).toBe('B/s');
  });

  it('data rate the other way, and a rate prefix that counts in 1000', () => {
    expect(convertValue(1_451_447_500, conversionFor(UNIT.bytes_per_second, outputUnitOf('b/s')))).toBe(11_611_580_000);
    expect(convertValue(11_611_580_000, conversionFor(UNIT.bits_per_second, outputUnitOf('Mb/s')))).toBeCloseTo(11_611.58, 6);
    expect(convertValue(11_611_580_000, conversionFor(UNIT.bits_per_second, outputUnitOf('GB/s')))).toBeCloseTo(1.4514475, 9);
  });

  it('data: bytes count in 1024, the product convention for GB as much as for GiB', () => {
    expect(convertValue(1_610_612_736, conversionFor(UNIT.bytes, outputUnitOf('GiB')))).toBe(1.5);
    expect(convertValue(1_610_612_736, conversionFor(UNIT.bytes, outputUnitOf('GB')))).toBe(1.5);
    expect(convertValue(2, conversionFor(UNIT.gibibytes, outputUnitOf('B')))).toBe(2 * 1024 ** 3);
  });

  it('a binary prefix says 1024 on every unit it stands on, not only on bytes', () => {
    // "MiB/s" means 1024² B/s — reading it as SI 1e6 silently loses ~5% of the value.
    expect(convertValue(1_048_576, conversionFor(UNIT.bytes_per_second, outputUnitOf('MiB/s')))).toBe(1);
    expect(convertValue(8_589_934_592, conversionFor(UNIT.bits_per_second, outputUnitOf('GiB/s')))).toBe(1);
    expect(convertValue(1_073_741_824, conversionFor(UNIT.hertz, outputUnitOf('GiHz')))).toBe(1);
    // The plain prefix keeps its own family's base: a rate counts 1000, bytes count 1024.
    expect(convertValue(1_000_000, conversionFor(UNIT.bytes_per_second, outputUnitOf('MB/s')))).toBe(1);
    expect(convertValue(1_048_576, conversionFor(UNIT.bytes, outputUnitOf('MB')))).toBe(1);
  });

  it('percent, power, frequency and time stay inside their own family', () => {
    expect(convertValue(1500, conversionFor(UNIT.watt, outputUnitOf('kW')))).toBe(1.5);
    expect(convertValue(2_400_000_000, conversionFor(UNIT.hertz, outputUnitOf('GHz')))).toBeCloseTo(2.4, 9);
    expect(convertValue(1500, conversionFor(UNIT.millisecond, outputUnitOf('s')))).toBe(1.5);
    expect(convertValue(91, conversionFor(UNIT.percent, outputUnitOf('%')))).toBe(91);
  });

  it('another family is no conversion, and the refusal names both sides', () => {
    expect(conversionFor(UNIT.percent, outputUnitOf('W'))).toBeNull();
    expect(conversionFor(UNIT.bits_per_second, outputUnitOf('%'))).toBeNull();
    expect(conversionFor(UNIT.bytes, outputUnitOf('B/s'))).toBeNull();
    expect(conversionFor(null, outputUnitOf('W'))).toBeNull();

    expect(unitRefusal('cpu_utilization_percent', UNIT.percent, outputUnitOf('W')))
      .toBe('cpu_utilization_percent is recorded in % (percent); W is power');
    expect(unitRefusal('write_iops', UNIT.io_per_second, outputUnitOf('W')))
      .toBe('write_iops is recorded in IOPS (io_per_second); W is power');
  });

  it('a unit the table does not group converts to itself, prefix included (IOPS is one measure under two keys)', () => {
    expect(convertValue(120, conversionFor(UNIT.io_per_second, outputUnitOf('IOPS')))).toBe(120);
    expect(familyNameOf(UNIT.bytes_per_second)).toBe('data_rate');
    expect(familyNameOf(UNIT.packets)).toBe('packets');
  });

  it('a value that is not a number stays empty; a converted value is never rounded here (the print rounds)', () => {
    const conversion = conversionFor(UNIT.bits_per_second, outputUnitOf('B/s'));
    expect(convertValue(null, conversion)).toBeNull();
    expect(convertValue(undefined, conversion)).toBeNull();
    expect(convertValue(1, conversionFor(UNIT.second, outputUnitOf('ms')))).toBe(1000);
    expect(convertValue(1 / 3, conversionFor(UNIT.percent, outputUnitOf('%')))).toBe(1 / 3);
    // value stays unrounded on the wire — rounding here would make filters/set_aggregate sum rounded rows.
    expect(convertValue(1_610_612_736, conversionFor(UNIT.bytes, outputUnitOf('GiB')))).toBe(1.5);
  });
});
