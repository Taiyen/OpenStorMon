import { TestSectionDTO } from '@dto/testSection.dto';

/**
 * Interface defining the TestManager contract.
 */
interface ITestManager {
  /**
   * Adds a section with label, success flag, and optional acceptable flag and text.
   * @param label - The title of the test section.
   * @param success - Boolean indicating if the test was successful.
   * @param text - Optional descriptive text for the section.
   * @param acceptable - Optional flag indicating if the result is acceptable, even if not successful.
   */
  addSection(label: string, success: boolean, text?: string, acceptable?: boolean): void;

  /**
   * Adds multiple sections at once.
   * @param sections - Array of sections to add.
   */
  addSections(sections: { label: string; success: boolean; text?: string; acceptable?: boolean }[]): void;

  /**
   * Logs a message for debugging purposes.
   * @param message - The message to log.
   */
  log(message: string): void;
}

/**
 * Manages test sections and responses for a task.
 *
 * This class is responsible for handling test sections, sending responses,
 * and managing logs for test-related actions.
 */
export class TestManager implements ITestManager {
  private onSectionAddedCallback: (response: TestSectionDTO) => void;

  /**
   * Initializes the TestManager with a callback function to handle section responses.
   * @param callback - Function to invoke when a section is added.
   */
  constructor(callback: (response: TestSectionDTO) => void) {
    this.onSectionAddedCallback = callback;
  }

  /**
   * Adds a section with label, success flag, and optional acceptable flag and text.
   * Sends the section data to the callback.
   *
   * @param label - The title of the test section.
   * @param success - Boolean indicating if the test was successful.
   * @param text - Optional descriptive text for the section.
   * @param acceptable - Optional flag indicating if the result is acceptable, even if not successful.
   */
  public addSection(label: string, success: boolean, text?: string, acceptable: boolean = success): void {
    this.sendResponse({
      label,
      success,
      text: text || '',
      acceptable
    } as TestSectionDTO);
  }

  /**
   * Adds multiple sections at once.
   * Iterates through the array of sections and calls addSection for each.
   *
   * @param sections - Array of sections to add.
   */
  public addSections(sections: { label: string; success: boolean; text?: string; acceptable?: boolean }[]): void {
    sections.forEach(({ label, success, text, acceptable }) => {
      this.addSection(label, success, text, acceptable);
    });
  }

  /**
   * Creates an error response section when a test fails.
   * Sends the error section to the callback.
   *
   * @param error - The error that occurred.
   */
  public createErrorResponse(error: Error): void {
    this.sendResponse({
      label: 'Task Error',
      success: false,
      text: `An error occurred: ${error.message}`,
      acceptable: false
    } as TestSectionDTO);
  }

  /**
   * Sends a response to the callback function, if defined.
   * Handles errors that occur within the callback function.
   *
   * @param section - The TestSectionDTO object to send as a response.
   */
  private sendResponse(section: TestSectionDTO): void {
    if (this.onSectionAddedCallback) {
      try {
        this.onSectionAddedCallback(section);
      } catch (error) {
        this.log(`Error in callback: ${error.message}`);
      }
    }
  }

  /**
   * Logs a message for debugging purposes.
   *
   * @param message - The message to log.
   */
  public log(message: string): void {
    console.log(message);
  }
}
