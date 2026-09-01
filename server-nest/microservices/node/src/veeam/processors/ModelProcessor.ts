export class ModelProcessor {
  /**
   * Process raw data into an array of model instances.
   *
   * @param data - Raw data to process (can be an array or an object with an "items" array).
   * @param model - The model class to instantiate.
   * @returns An array of model instances.
   */
  static process<T>(data: any, model: { new(data: any): T }): T[] {

    if (!data) {
      throw new Error('Invalid data: No data provided.');
    }

    if (!Array.isArray(data)) {
      if (data.items && Array.isArray(data.items)) {
        data = data.items;
      } else {
        throw new Error('Invalid data format: Expected an array or an object with an "items" array.');
      }
    }

    return data.map((item: any) => {
      const instance = new model(item);
      if (!(instance instanceof model)) {
        console.error("Instance is not of expected type:", item);
      }
      return instance;
    });
  }
}
