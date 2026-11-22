import { describe, expect, it } from 'vitest';
import { AlertingSection, ALERTING_SECTIONS, ALERTING_SECTION_DEFAULT, getAllowedAlertingSections, getDefaultAlertingSectionPath, resolveAlertingSection } from './alertingMenu';

// widened: the `as const` tuple type lacks adminOnly on the members that leave it out
const sections: readonly AlertingSection[] = ALERTING_SECTIONS;
const adminSections = sections.filter(s => s.adminOnly);
const publicSections = sections.filter(s => !s.adminOnly);
const [adminSection] = adminSections;
const [publicSection] = publicSections;
/** Slug as it appears in the URL: the section path without its leading slash. */
const slugOf = (section: AlertingSection) => section.path.substring(1);

describe('ALERTING_SECTION_DEFAULT', () => {
  // the static fallback has no admin check, so an adminOnly first section would trap a non-admin
  it('first section is never adminOnly', () => {
    const [first]: readonly AlertingSection[] = ALERTING_SECTIONS;
    expect(first.adminOnly).toBeFalsy();
  });
});

describe('getDefaultAlertingSectionPath', () => {
  it('matches the static default for an admin', () => {
    expect(getDefaultAlertingSectionPath(true)).toBe(ALERTING_SECTION_DEFAULT);
  });

  it('matches the static default for a non-admin, since the first section is not adminOnly', () => {
    expect(getDefaultAlertingSectionPath(false)).toBe(ALERTING_SECTION_DEFAULT);
  });
});

describe('getAllowedAlertingSections', () => {
  it('keeps every section for an admin', () => {
    expect(getAllowedAlertingSections(ALERTING_SECTIONS, true)).toHaveLength(ALERTING_SECTIONS.length);
  });

  it('drops admin-only sections for a non-admin', () => {
    expect(adminSections.length).toBeGreaterThan(0);
    expect(getAllowedAlertingSections(ALERTING_SECTIONS, false)).toEqual(publicSections);
  });
});

describe('resolveAlertingSection', () => {
  it('resolves a known slug', () => {
    expect(resolveAlertingSection(ALERTING_SECTIONS, slugOf(publicSection), false)).toBe(publicSection);
  });

  it('returns null for an unknown slug', () => {
    expect(resolveAlertingSection(ALERTING_SECTIONS, 'nope', true)).toBeNull();
  });

  it('returns null for an admin-only slug when the user is not an admin', () => {
    expect(resolveAlertingSection(ALERTING_SECTIONS, slugOf(adminSection), false)).toBeNull();
  });

  it('resolves an admin-only slug for an admin', () => {
    expect(resolveAlertingSection(ALERTING_SECTIONS, slugOf(adminSection), true)).toBe(adminSection);
  });

  it('returns null when the slug is missing', () => {
    expect(resolveAlertingSection(ALERTING_SECTIONS, undefined, true)).toBeNull();
  });
});
