import { TestManager } from './TestManager';
import { TestSectionDTO } from '@dto/testSection.dto';

describe('TestManager', () => {
  let testManager: TestManager;
  let sections: TestSectionDTO[];

  beforeEach(() => {
    sections = [];
    testManager = new TestManager((section: TestSectionDTO) => sections.push(section));
  });

  it('should add a test section successfully', () => {
    testManager.addSection('Test Section', true, 'All is well', true);

    expect(sections.length).toBe(1);
    expect(sections[0].label).toBe('Test Section');
    expect(sections[0].success).toBe(true);
    expect(sections[0].text).toBe('All is well');
    expect(sections[0].acceptable).toBe(true);
  });

  it('should add multiple sections successfully', () => {
    const inputSections = [
      { label: 'Section 1', success: true, text: 'First test passed', acceptable: true },
      { label: 'Section 2', success: false, text: 'Second test failed', acceptable: false },
      { label: 'Section 3', success: true, text: 'Third test passed' }, // Acceptable defaults to success
    ];

    testManager.addSections(inputSections);

    expect(sections.length).toBe(3);

    // Validate first section
    expect(sections[0].label).toBe('Section 1');
    expect(sections[0].success).toBe(true);
    expect(sections[0].text).toBe('First test passed');
    expect(sections[0].acceptable).toBe(true);

    // Validate second section
    expect(sections[1].label).toBe('Section 2');
    expect(sections[1].success).toBe(false);
    expect(sections[1].text).toBe('Second test failed');
    expect(sections[1].acceptable).toBe(false);

    // Validate third section
    expect(sections[2].label).toBe('Section 3');
    expect(sections[2].success).toBe(true);
    expect(sections[2].text).toBe('Third test passed');
    expect(sections[2].acceptable).toBe(true);
  });

  it('should handle error response creation', () => {
    const error = new Error('Test Error');
    testManager.createErrorResponse(error);

    expect(sections.length).toBe(1);
    expect(sections[0].label).toBe('Task Error');
    expect(sections[0].success).toBe(false);
    expect(sections[0].text).toBe('An error occurred: Test Error');
    expect(sections[0].acceptable).toBe(false);
  });

});
