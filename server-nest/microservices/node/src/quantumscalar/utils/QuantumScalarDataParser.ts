/**
 * QuantumScalar Data Parser - Main parsing orchestrator
 */

import { UtilityFunctions } from '../../ts-modules/UtilityFunctions';
import { XmlToJsonConverter, ConversionResult, XmlConversionOptions } from './XmlToJsonConverter';
import { TapeLibraryData } from '../../tape-core';

/**
 * Parse operation result interface
 */
export interface ParseResult {
  success: boolean;
  data?: any;
  originalFormat: string;
  outputFormat: string;
  error?: string;
  metadata?: {
    processingTime?: number;
    elementsProcessed?: number;
    rootElement?: string;
    dataSize?: number;
  };
}

/**
 * Parser configuration interface
 */
export interface ParserConfiguration {
  /**
   * Force specific output format (default: JSON)
   */
  outputFormat?: string;

  /**
   * XML conversion options
   */
  xmlOptions?: Partial<XmlConversionOptions>;

  /**
   * Enable data validation after parsing
   */
  validateOutput?: boolean;

  /**
   * Apply QuantumScalar specific transformations
   */
  applyQuantumScalarTransforms?: boolean;

  /**
   * Enable detailed metadata collection
   */
  collectMetadata?: boolean;

  /**
   * Custom data transformers
   */
  customTransformers?: Map<string, (data: any) => any>;
}

/**
 * Parser statistics interface
 */
export interface ParserStatistics {
  totalParseOperations: number;
  successfulParses: number;
  failedParses: number;
  xmlToJsonConversions: number;
  jsonPassthroughs: number;
  averageProcessingTime: number;
  lastOperationTime: Date;
  errorCounts: Map<string, number>;
}

/**
 * Main QuantumScalar data parser class with comprehensive OOP design
 */
export class QuantumScalarDataParser {
  private config: ParserConfiguration;
  private statistics: ParserStatistics;
  private quantumScalarConverter: (xmlData: string) => ConversionResult;

  /**
   * Default parser configuration
   */
  private static readonly DEFAULT_CONFIG: ParserConfiguration = {
    outputFormat: UtilityFunctions.DataFormat.JSON,
    xmlOptions: {
      preserveAttributes: true,
      attributePrefix: '@',
      arrayMode: true,
      parseNumbers: true,
      parseBooleans: true,
      trimValues: true
    },
    validateOutput: true,
    applyQuantumScalarTransforms: true,
    collectMetadata: true,
    customTransformers: new Map()
  };

  /**
   * Constructor with optional configuration
   */
  constructor(config: Partial<ParserConfiguration> = {}) {
    this.config = { ...QuantumScalarDataParser.DEFAULT_CONFIG, ...config };
    this.statistics = this.initializeStatistics();
    this.quantumScalarConverter = XmlToJsonConverter.createQuantumScalarConverter();
  }

  /**
   * Main parse method - automatically detects format and converts as needed
   */
  parse(rawData: string | Buffer): ParseResult {
    const startTime = Date.now();
    this.statistics.totalParseOperations++;
    this.statistics.lastOperationTime = new Date();

    try {
      // Convert Buffer to string if needed
      const dataString = Buffer.isBuffer(rawData) ? rawData.toString('utf8') : rawData;
      const dataSize = dataString.length;

      // Detect input format
      const detectedFormat = UtilityFunctions.detectFormat(dataString);

      if (detectedFormat === UtilityFunctions.DataFormat.UNKNOWN) {
        return this.createErrorResult(
          'Unable to detect data format',
          detectedFormat,
          startTime,
          dataSize
        );
      }

      // Process based on detected format
      let parseResult: ParseResult;

      if (detectedFormat === UtilityFunctions.DataFormat.XML) {
        parseResult = this.handleXmlData(dataString, startTime, dataSize);
        this.statistics.xmlToJsonConversions++;
      } else if (detectedFormat === UtilityFunctions.DataFormat.JSON) {
        parseResult = this.handleJsonData(dataString, startTime, dataSize);
        this.statistics.jsonPassthroughs++;
      } else {
        parseResult = this.createErrorResult(
          `Unsupported format: ${detectedFormat}`,
          detectedFormat,
          startTime,
          dataSize
        );
      }

      // Update statistics
      if (parseResult.success) {
        this.statistics.successfulParses++;
      } else {
        this.statistics.failedParses++;
        this.updateErrorStatistics(parseResult.error || 'Unknown error');
      }

      this.updateProcessingTimeStatistics(Date.now() - startTime);

      return parseResult;

    } catch (error) {
      this.statistics.failedParses++;
      const errorMessage = error instanceof Error ? error.message : 'Unknown parsing error';
      this.updateErrorStatistics(errorMessage);

      return this.createErrorResult(
        errorMessage,
        UtilityFunctions.DataFormat.UNKNOWN,
        startTime,
        typeof rawData === 'string' ? rawData.length : rawData.length
      );
    }
  }

  /**
   * Handle XML data parsing and conversion
   */
  private handleXmlData(
    xmlData: string,
    startTime: number,
    dataSize: number
  ): ParseResult {
    // Convert XML to JSON
    const conversionResult = this.config.applyQuantumScalarTransforms
      ? this.quantumScalarConverter(xmlData)
      : XmlToJsonConverter.convert(xmlData, this.config.xmlOptions);

    if (!conversionResult.success) {
      return this.createErrorResult(
        conversionResult.error || 'XML conversion failed',
        UtilityFunctions.DataFormat.XML,
        startTime,
        dataSize
      );
    }

    let processedData = conversionResult.data;

    // Apply custom transformers
    if (this.config.customTransformers && this.config.customTransformers.size > 0) {
      processedData = this.applyCustomTransformers(processedData);
    }

    // Validate output if enabled
    if (this.config.validateOutput) {
      const validationResult = this.validateParsedData(processedData);
      if (!validationResult.isValid) {
        return this.createErrorResult(
          `Validation failed: ${validationResult.errors?.join(', ')}`,
          UtilityFunctions.DataFormat.XML,
          startTime,
          dataSize
        );
      }
    }

    return {
      success: true,
      data: processedData,
      originalFormat: UtilityFunctions.DataFormat.XML,
      outputFormat: UtilityFunctions.DataFormat.JSON,
      metadata: this.config.collectMetadata ? {
        processingTime: Date.now() - startTime,
        elementsProcessed: conversionResult.metadata?.elementsProcessed,
        rootElement: conversionResult.metadata?.rootElement,
        dataSize
      } : undefined
    };
  }

  /**
   * Handle JSON data (passthrough with optional validation)
   */
  private handleJsonData(
    jsonData: string,
    startTime: number,
    dataSize: number
  ): ParseResult {
    try {
      let parsedData = JSON.parse(jsonData);

      // Apply custom transformers
      if (this.config.customTransformers && this.config.customTransformers.size > 0) {
        parsedData = this.applyCustomTransformers(parsedData);
      }

      // Validate output if enabled
      if (this.config.validateOutput) {
        const validationResult = this.validateParsedData(parsedData);
        if (!validationResult.isValid) {
          return this.createErrorResult(
            `Validation failed: ${validationResult.errors?.join(', ')}`,
            UtilityFunctions.DataFormat.JSON,
            startTime,
            dataSize
          );
        }
      }

      return {
        success: true,
        data: parsedData,
        originalFormat: UtilityFunctions.DataFormat.JSON,
        outputFormat: UtilityFunctions.DataFormat.JSON,
        metadata: this.config.collectMetadata ? {
          processingTime: Date.now() - startTime,
          dataSize
        } : undefined
      };

    } catch (error) {
      return this.createErrorResult(
        `JSON parsing failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
        UtilityFunctions.DataFormat.JSON,
        startTime,
        dataSize
      );
    }
  }

  /**
   * Apply custom transformers to processed data
   */
  private applyCustomTransformers(data: any): any {
    let transformedData = data;

    for (const [name, transformer] of this.config.customTransformers!) {
      try {
        transformedData = transformer(transformedData);
      } catch (error) {
        console.warn(`Custom transformer '${name}' failed:`, error);
      }
    }

    return transformedData;
  }

  /**
   * Validate parsed data structure
   */
  private validateParsedData(data: any): { isValid: boolean; errors?: string[] } {
    const errors: string[] = [];

    if (data === null || data === undefined) {
      errors.push('Parsed data is null or undefined');
    }

    if (typeof data === 'string' && data.trim() === '') {
      errors.push('Parsed data is empty string');
    }

    // Add more validation rules as needed for QuantumScalar data
    if (typeof data === 'object' && Object.keys(data).length === 0) {
      errors.push('Parsed data is empty object');
    }

    return {
      isValid: errors.length === 0,
      errors: errors.length > 0 ? errors : undefined
    };
  }

  /**
   * Create standardized error result
   */
  private createErrorResult(
    error: string,
    originalFormat: string,
    startTime: number,
    dataSize: number
  ): ParseResult {
    return {
      success: false,
      error,
      originalFormat,
      outputFormat: this.config.outputFormat || UtilityFunctions.DataFormat.JSON,
      metadata: this.config.collectMetadata ? {
        processingTime: Date.now() - startTime,
        dataSize
      } : undefined
    };
  }

  /**
   * Initialize parser statistics
   */
  private initializeStatistics(): ParserStatistics {
    return {
      totalParseOperations: 0,
      successfulParses: 0,
      failedParses: 0,
      xmlToJsonConversions: 0,
      jsonPassthroughs: 0,
      averageProcessingTime: 0,
      lastOperationTime: new Date(),
      errorCounts: new Map()
    };
  }

  /**
   * Update error statistics
   */
  private updateErrorStatistics(error: string): void {
    const count = this.statistics.errorCounts.get(error) || 0;
    this.statistics.errorCounts.set(error, count + 1);
  }

  /**
   * Update processing time statistics
   */
  private updateProcessingTimeStatistics(processingTime: number): void {
    const totalOps = this.statistics.totalParseOperations;
    const currentAvg = this.statistics.averageProcessingTime;
    this.statistics.averageProcessingTime =
      ((currentAvg * (totalOps - 1)) + processingTime) / totalOps;
  }

  /**
   * Get parser statistics
   */
  getStatistics(): ParserStatistics {
    return { ...this.statistics };
  }

  /**
   * Reset parser statistics
   */
  resetStatistics(): void {
    this.statistics = this.initializeStatistics();
  }

  /**
   * Update parser configuration
   */
  updateConfiguration(newConfig: Partial<ParserConfiguration>): void {
    this.config = { ...this.config, ...newConfig };

    // Recreate QuantumScalar converter if XML options changed
    if (newConfig.xmlOptions || newConfig.applyQuantumScalarTransforms !== undefined) {
      this.quantumScalarConverter = XmlToJsonConverter.createQuantumScalarConverter();
    }
  }

  /**
   * Get current configuration
   */
  getConfiguration(): ParserConfiguration {
    return { ...this.config };
  }

  /**
   * Parse multiple data sources in batch
   */
  parseBatch(dataArray: (string | Buffer)[]): ParseResult[] {
    return dataArray.map(data => this.parse(data));
  }

  /**
   * Static factory method for quick parsing without instance creation
   */
  static quickParse(data: string | Buffer, config?: Partial<ParserConfiguration>): ParseResult {
    const parser = new QuantumScalarDataParser(config);
    return parser.parse(data);
  }
}