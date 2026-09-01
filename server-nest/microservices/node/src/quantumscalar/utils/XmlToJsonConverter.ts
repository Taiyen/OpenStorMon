/**
 * XML to JSON Converter for QuantumScalar Data Parser
 */

/**
 * Conversion configuration options
 */
export interface XmlConversionOptions {
  /**
   * Preserve XML attributes as properties
   */
  preserveAttributes?: boolean;

  /**
   * Attribute prefix in JSON output
   */
  attributePrefix?: string;

  /**
   * Text content property name
   */
  textNodeName?: string;

  /**
   * Convert array-like structures to actual arrays
   */
  arrayMode?: boolean;

  /**
   * Remove empty elements
   */
  ignoreEmpty?: boolean;

  /**
   * Convert string numbers to numeric values
   */
  parseNumbers?: boolean;

  /**
   * Convert string booleans to boolean values
   */
  parseBooleans?: boolean;

  /**
   * Trim whitespace from values
   */
  trimValues?: boolean;

  /**
   * Custom tag processors
   */
  tagProcessors?: Map<string, (value: any) => any>;
}

/**
 * Conversion result interface
 */
export interface ConversionResult {
  success: boolean;
  data?: any;
  error?: string;
  metadata?: {
    rootElement?: string;
    processingTime?: number;
    elementsProcessed?: number;
  };
}

/**
 * XML to JSON converter class with advanced configuration options
 */
export class XmlToJsonConverter {
  private static readonly DEFAULT_OPTIONS: XmlConversionOptions = {
    preserveAttributes: true,
    attributePrefix: '@',
    textNodeName: '#text',
    arrayMode: true,
    ignoreEmpty: true,
    parseNumbers: true,
    parseBooleans: true,
    trimValues: true,
    tagProcessors: new Map()
  };

  /**
   * Convert XML string to JSON object
   */
  static convert(xmlData: string, options: Partial<XmlConversionOptions> = {}): ConversionResult {
    const startTime = Date.now();
    const mergedOptions = { ...this.DEFAULT_OPTIONS, ...options };

    try {
      const result = this.parseXmlString(xmlData, mergedOptions);
      const processingTime = Date.now() - startTime;

      return {
        success: true,
        data: result.data,
        metadata: {
          rootElement: result.rootElement,
          processingTime,
          elementsProcessed: result.elementsProcessed
        }
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown conversion error'
      };
    }
  }

  /**
   * Simple XML parser implementation (basic DOM-like parsing)
   */
  private static parseXmlString(xmlData: string, options: XmlConversionOptions): {
    data: any;
    rootElement?: string;
    elementsProcessed: number;
  } {
    let elementsProcessed = 0;
    let rootElement: string | undefined;

    // Remove XML declaration
    const cleanXml = xmlData.replace(/<\?xml[^>]*\?>/i, '').trim();

    // Basic XML parsing using regex (simplified approach)
    const parseElement = (xml: string): any => {
      xml = xml.trim();

      // Handle empty content
      if (!xml) {
        return options.ignoreEmpty ? undefined : '';
      }

      // Check for text content only
      if (!xml.startsWith('<')) {
        return this.processValue(xml, options);
      }

      // Extract root tag (support namespace prefixes like ns2:tagName)
      const tagMatch = xml.match(/^<([\w:]+)([^>]*?)>(.*)<\/\1>$/s);
      if (!tagMatch) {
        // Self-closing tag (support namespace prefixes)
        const selfClosingMatch = xml.match(/^<([\w:]+)([^>]*?)\/?>$/);
        if (selfClosingMatch) {
          const [, tagName, attributes] = selfClosingMatch;
          elementsProcessed++;

          if (!rootElement) rootElement = tagName;

          const result: any = {};

          // Process attributes
          if (attributes && options.preserveAttributes) {
            const attrs = this.parseAttributes(attributes);
            Object.keys(attrs).forEach(key => {
              result[`${options.attributePrefix}${key}`] = attrs[key];
            });
          }

          return options.ignoreEmpty && Object.keys(result).length === 0 ? undefined : result;
        }
        throw new Error(`Invalid XML structure: ${xml.substring(0, 100)}...`);
      }

      const [, tagName, attributes, content] = tagMatch;
      elementsProcessed++;

      if (!rootElement) rootElement = tagName;

      const result: any = {};

      // Process attributes
      if (attributes && options.preserveAttributes) {
        const attrs = this.parseAttributes(attributes);
        Object.keys(attrs).forEach(key => {
          result[`${options.attributePrefix}${key}`] = attrs[key];
        });
      }

      // Process content
      if (content.trim()) {
        // Check if content contains child elements
        if (content.includes('<')) {
          const children = this.parseChildren(content, options);
          Object.assign(result, children);
        } else {
          // Text content only
          const textValue = this.processValue(content, options);
          if (Object.keys(result).length === 0) {
            return textValue;
          } else {
            result[options.textNodeName!] = textValue;
          }
        }
      }

      // Apply custom tag processor if available
      if (options.tagProcessors?.has(tagName)) {
        return options.tagProcessors.get(tagName)!(result);
      }

      return options.ignoreEmpty && Object.keys(result).length === 0 ? undefined : result;
    };

    const data = parseElement(cleanXml);
    return { data, rootElement, elementsProcessed };
  }

  /**
   * Parse XML attributes from attribute string
   */
  private static parseAttributes(attributeString: string): Record<string, any> {
    const attributes: Record<string, any> = {};
    const attrRegex = /(\w+)\s*=\s*["']([^"']*)["']/g;
    let match;

    while ((match = attrRegex.exec(attributeString)) !== null) {
      const [, name, value] = match;
      attributes[name] = value;
    }

    return attributes;
  }

  /**
   * Parse child elements from content string
   */
  private static parseChildren(content: string, options: XmlConversionOptions): any {
    const result: any = {};
    const elementRegex = /<([\w:]+)([^>]*?)(?:\/>|>(.*?)<\/\1>)/gs;
    let match;
    let lastIndex = 0;
    const elementCounts: Record<string, number> = {};

    while ((match = elementRegex.exec(content)) !== null) {
      const [fullMatch, tagName, attributes, innerContent = ''] = match;

      // Count occurrences of each element
      elementCounts[tagName] = (elementCounts[tagName] || 0) + 1;

      // Create element object
      const elementData: any = {};

      // Process attributes
      if (attributes && options.preserveAttributes) {
        const attrs = this.parseAttributes(attributes);
        Object.keys(attrs).forEach(key => {
          elementData[`${options.attributePrefix}${key}`] = attrs[key];
        });
      }

      // Process inner content
      if (innerContent) {
        if (innerContent.includes('<')) {
          // Nested elements
          const nestedChildren = this.parseChildren(innerContent, options);
          Object.assign(elementData, nestedChildren);
        } else {
          // Text content
          const textValue = this.processValue(innerContent, options);
          if (Object.keys(elementData).length === 0) {
            result[tagName] = textValue;
            continue;
          } else {
            elementData[options.textNodeName!] = textValue;
          }
        }
      }

      // Handle array mode
      if (options.arrayMode && elementCounts[tagName] > 1) {
        if (!Array.isArray(result[tagName])) {
          result[tagName] = result[tagName] ? [result[tagName]] : [];
        }
        result[tagName].push(Object.keys(elementData).length === 0 ? null : elementData);
      } else {
        result[tagName] = Object.keys(elementData).length === 0 ? null : elementData;
      }

      lastIndex = match.index + fullMatch.length;
    }

    // Handle any remaining text content
    const remainingText = content.substring(lastIndex).trim();
    if (remainingText && !remainingText.includes('<')) {
      const textValue = this.processValue(remainingText, options);
      if (Object.keys(result).length === 0) {
        return textValue;
      } else {
        result[options.textNodeName!] = textValue;
      }
    }

    return result;
  }

  /**
   * Process and convert text values according to options
   */
  private static processValue(value: string, options: XmlConversionOptions): any {
    let processedValue = options.trimValues ? value.trim() : value;

    // Parse numbers
    if (options.parseNumbers && /^-?\d+\.?\d*$/.test(processedValue)) {
      const numValue = Number(processedValue);
      if (!isNaN(numValue)) {
        return numValue;
      }
    }

    // Parse booleans
    if (options.parseBooleans) {
      const lowerValue = processedValue.toLowerCase();
      if (lowerValue === 'true' || lowerValue === 'false') {
        return lowerValue === 'true';
      }
    }

    return processedValue;
  }

  /**
   * Create specialized converter for QuantumScalar data formats
   */
  static createQuantumScalarConverter(): (xmlData: string) => ConversionResult {
    const quantumScalarOptions: XmlConversionOptions = {
      ...this.DEFAULT_OPTIONS,
      tagProcessors: new Map([
        // Custom processors for QuantumScalar specific elements
        ['coordinate', (value: any) => {
          // Convert coordinate elements to more structured format
          return {
            column: value.column,
            frame: value.frame,
            rack: value.rack,
            row: value.row,
            section: value.section,
            type: value.type
          };
        }],
        ['settings', (value: any) => {
          // Flatten settings structure
          return value;
        }],
        ['type', (value: any) => {
          // Handle drive type information
          return value;
        }]
      ])
    };

    return (xmlData: string) => this.convert(xmlData, quantumScalarOptions);
  }

  /**
   * Batch convert multiple XML strings
   */
  static convertBatch(xmlDataArray: string[], options: Partial<XmlConversionOptions> = {}): ConversionResult[] {
    return xmlDataArray.map(xmlData => this.convert(xmlData, options));
  }
}