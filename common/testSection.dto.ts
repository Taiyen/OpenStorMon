import { ITestSection } from '@dto/microserviceResponse.dto';

export class TestSectionDTO implements ITestSection {
  label: string;
  success: boolean;
  /**
   * The acceptable property indicates whether the test result is sufficient to proceed, 
   * even if not fully successful. It allows distinguishing between complete success and partial 
   * results that are still deemed satisfactory.
   */
  acceptable?: boolean;
  text?: string;

  constructor(label: string, success: boolean, text: string = '', acceptable: boolean = false) {
    this.label = label;
    this.success = success;
    this.text = text;
    this.acceptable = acceptable;
  }
}
