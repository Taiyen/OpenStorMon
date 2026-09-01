/**
 * A utility class to handle data processing in batches. Supports both arrays and object records.
 * Processes each batch asynchronously by invoking a provided callback function.
 */
export class BatchMiddleware {
  private batchSize: number;

  /**
   * Initializes BatchMiddleware with a specified batch size.
   * 
   * @param batchSize - The maximum number of items to process in each batch.
   * @example
   * ```typescript
   * const middleware = new BatchMiddleware(50);
   * ```
   */
  constructor(batchSize: number = 100) {
    this.batchSize = batchSize;
  }

  /**
   * Processes data in batches. Supports both array and object record inputs.
   * 
   * @template T - The type of data items.
   * @param data - The data to process, which can be an array of items or an object record.
   *    Example array data:
   *    ```typescript
   *    [
   *      {
   *        "hostcfg_id": "6379eefa-0ff0-40f5-995b-05c6ba6808b3",
   *        "hw_type": "ceph",
   *        "item_id": "6379eefa-0ff0-40f5-995b-05c6ba6808b3",
   *        "label": "ceph",
   *        "parents": [],
   *        "subsystem": "device"
   *      },
   *      {
   *        "item_id": "27f9483e22",
   *        "label": ".mgr",
   *        "hw_type": "ceph",
   *        "subsystem": "pool",
   *        "parents": [
   *          "6379eefa-0ff0-40f5-995b-05c6ba6808b3"
   *        ]
   *      }
   *    ]
   *    ```
   *    Example object data:
   *    ```typescript
   *    {
   *      "ceph": {
   *        "pool": {
   *          "27f9483e22": {
   *            "1730199000": {
   *              "io_rate": 895,
   *              "data_rate": 9793536,
   *              "block_size": 10942.4983,
   *              // more metrics here
   *            }
   *          },
   *          "22f1ba5b57": {
   *            "1730199000": {
   *              "io_rate": 31161198,
   *              "data_rate": 258163593216,
   *              "block_size": 8284.7775,
   *              // more metrics here
   *            }
   *          }
   *        }
   *      }
   *    }
   *    ```
   * @param processBatch - An async callback function to process each batch.
   *    Receives `batchedData`, which is either an array or object record with the current batch of data,
   *    and `batchIndex`, which indicates the current batch number (starting from 0).
   * @returns A Promise that resolves when all batches have been processed.
   * 
   * @example
   * ```typescript
   * const data = [
   *   { hostcfg_id: '6379eefa-0ff0-40f5-995b-05c6ba6808b3', hw_type: 'ceph', label: 'ceph' },
   *   { item_id: '27f9483e22', label: '.mgr', hw_type: 'ceph' },
   *   // more items
   * ];
   * 
   * await middleware.process(data, async (batch, index) => {
   *   console.log(`Processing batch ${index + 1}`, batch);
   * });
   * ```
   */
  public async process<T>(
    data: T[] | Record<string, T>,
    processBatch: (batchedData: T[] | Record<string, T>, batchIndex: number) => Promise<void>
  ): Promise<void> {
    const isArrayInput = Array.isArray(data);
    const keys = isArrayInput ? (data as T[]).map((_, index) => index.toString()) : Object.keys(data);
    const totalBatches = Math.ceil(keys.length / this.batchSize);

    for (let i = 0; i < totalBatches; i++) {
      const start = i * this.batchSize;
      const end = start + this.batchSize;
      const batchKeys = keys.slice(start, end);

      let batchedData: T[] | Record<string, T>;

      if (isArrayInput) {
        // If data is an array, slice it directly to get the batch
        batchedData = (data as T[]).slice(start, end);
      } else {
        // If data is an object record, construct a new object for the batch
        batchedData = {};
        batchKeys.forEach(key => {
          batchedData[key] = (data as Record<string, T>)[key];
        });
      }

      await processBatch(batchedData, i);
    }
  }
}
