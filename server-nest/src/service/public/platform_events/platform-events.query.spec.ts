import { facetSql, keptSql, kindsInUseSql, lastBeforeSql, likePattern, matchedSql, pageSql } from './platform-events.query';

const NUTANIX = { type: 'nutanix_event', itemIds: ['ntnx-1'], match: [{ index: 1, values: ['kCritical'] }] };
const OCP = { type: 'ocp_event', itemIds: ['ocp-1', 'ocp-2'], match: [{ index: 3, values: ['Warning'] }] };
const FROM = new Date('2026-09-11T00:00:00Z');
const TO = new Date('2026-09-18T00:00:00Z');

describe('platform events SQL', () => {
  it('binds every value as a parameter and each table to its own objects', () => {
    const { sql, params } = matchedSql([NUTANIX, OCP], { from: FROM, to: TO });
    expect(sql).toBe('SELECT type, COUNT(*)::int AS count FROM events WHERE '
      + '(type = $1 AND item_id = ANY($2) AND time >= $3 AND time <= $4 AND (data[1] = ANY($5))) OR '
      + '(type = $6 AND item_id = ANY($7) AND time >= $8 AND time <= $9 AND (data[3] = ANY($10))) GROUP BY type');
    expect(params).toEqual(['nutanix_event', ['ntnx-1'], FROM, TO, ['kCritical'], 'ocp_event', ['ocp-1', 'ocp-2'], FROM, TO, ['Warning']]);
  });

  it('what NG keeps is counted without the window or the match', () => {
    const { sql, params } = keptSql([NUTANIX]);
    expect(sql).toContain('MIN(time) AS first, MAX(time) AS last');
    expect(sql).not.toContain('time >=');
    expect(sql).not.toContain('data[');
    expect(params).toEqual(['nutanix_event', ['ntnx-1']]);
  });

  it('the newest event before the window keeps the match and the text, never the window', () => {
    const { sql, params } = lastBeforeSql([NUTANIX], { from: FROM, to: TO, text: 'disk' }, FROM);
    expect(sql).toContain('time < $3');
    expect(sql).not.toContain('time >=');
    expect(sql).toContain('data[1] = ANY($4)');
    expect(sql).toContain("ILIKE $5 ESCAPE '\\'");
    expect(params).toEqual(['nutanix_event', ['ntnx-1'], FROM, ['kCritical'], '%disk%']);
  });

  it('a text is matched literally in any field, whatever wildcard it holds', () => {
    expect(likePattern('100%_done\\x')).toBe('%100\\%\\_done\\\\x%');
    const { sql, params } = pageSql([NUTANIX], { text: '50%' }, 'newest_first', 40, 20);
    expect(sql).toContain('EXISTS (SELECT 1 FROM unnest(data) AS field(value) WHERE field.value ILIKE $4');
    expect(sql).toContain('ORDER BY time DESC, event_id DESC LIMIT $5 OFFSET $6');
    expect(params).toEqual(['nutanix_event', ['ntnx-1'], ['kCritical'], '%50\\%%', 20, 40]);
  });

  it('a facet groups one declared column over everything kept and asks one value more than it lists', () => {
    const { sql, params } = facetSql(OCP, 3);
    expect(sql).toBe('SELECT data[3] AS value, COUNT(*)::int AS count FROM events WHERE (type = $1 AND item_id = ANY($2)) '
      + 'GROUP BY 1 ORDER BY 2 DESC, 1 ASC LIMIT 51');
    expect(params).toEqual(['ocp_event', ['ocp-1', 'ocp-2']]);
  });

  it('the kinds in use are read with their class and never a soft-deleted object', () => {
    const { sql, params } = kindsInUseSql();
    expect(sql).toContain('JOIN hw_types h ON h.hw_type = o.hw_type');
    expect(sql).toContain('o.deleted_at IS NULL');
    expect(params).toEqual([]);
  });

  it('a column position is never anything but a whole number from 1', () => {
    expect(() => facetSql(OCP, 0)).toThrow();
    expect(() => matchedSql([{ ...NUTANIX, match: [{ index: 1.5, values: ['x'] }] }], {})).toThrow();
  });
});
