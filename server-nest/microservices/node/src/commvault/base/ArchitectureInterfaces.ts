/**
 * Core interfaces for Commvault Architecture System
 * Defines contracts for entity handlers and architecture nodes
 */

/**
 * Architecture Node - represents a single item in the menu structure
 * Stored in object_items table
 */
export interface ArchitectureNode {
  // Database columns
  item_id: string;          // Unique identifier (prefer GUID from API)
  label: string;            // Display name
  object_id?: string;       // Real object ID from API (optional - not needed for infrastructure nodes)
  hw_type: string;          // Hardware type (e.g., "commvault")
  subsystem: string;        // Node type (e.g., "job", "client", "category", "device")
  has_agent?: boolean;      // Whether this node has an agent (optional)

  // Relationships
  parents: string[];        // Array of all parent item_ids this node belongs to

  // Additional metadata (stored as JSONB)
  metadata?: ArchitectureMetadata;
}

/**
 * Metadata for architecture nodes
 */
export interface ArchitectureMetadata {
  // Role in hierarchy
  role?: 'primary' | 'reference';

  // Type-specific data
  object_type?: string;         // e.g., "vmbackup", "sqlbackup"
  application_id?: number;      // Job application ID (106, 81, 3...)
  status?: string;              // "Running", "Completed", etc.

  // UI configuration
  tabs?: string[];              // Available tabs for this node
  dynamic_children?: boolean;   // Whether children are loaded dynamically
  child_type?: string;          // Type of children (e.g., "job")

  // Relationships
  relationships?: {
    clientId?: string;
    instanceId?: string;
    mediaAgentId?: string;
    storagePoolId?: string;
    libraryId?: string;
    [key: string]: string | undefined;
  };

  // Additional properties
  [key: string]: any;
}

/**
 * Entity extracted from API response
 */
export interface Entity {
  id: string | number;
  guid?: string;              // Preferred unique identifier
  [key: string]: any;
}

/**
 * Entity Handler Interface
 * Each handler is responsible for one entity type (job, client, etc.)
 */
export interface IEntityHandler<T extends Entity = Entity> {
  // Handler identification
  readonly entityType: string;

  /**
   * Extract entities from API data
   * @param apiData Raw API response data
   * @returns Array of typed entities
   */
  extractEntities(apiData: any): T[];

  /**
   * Build parents array for an entity
   * Defines all locations where this entity should appear
   * @param entity The entity to build parents for
   * @param pathBuilder Helper to build valid paths
   * @returns Array of parent item_ids
   */
  buildParents(entity: T, pathBuilder: PathBuilder): string[];

  /**
   * Generate display label for entity
   * @param entity The entity
   * @returns Human-readable label
   */
  buildLabel(entity: T): string;

  /**
   * Build metadata for entity
   * @param entity The entity
   * @returns Metadata object
   */
  buildMetadata(entity: T): ArchitectureMetadata;

  /**
   * Build item_id for entity
   * Can be overridden by handlers for custom ID formats (e.g., AgentHandlerNew)
   * @param entity The entity
   * @param hostcfgId Host configuration ID
   * @returns Unique item_id string
   */
  buildItemId(entity: T, hostcfgId: string): string;

  /**
   * Validate if data contains this entity type
   * @param apiData Raw API response data
   * @returns true if handler can process this data
   */
  canHandle(apiData: any): boolean;

  /**
   * Get subsystem for entity (optional - for dynamic subsystem assignment)
   * If not provided, entityType is used as subsystem
   * Useful for job types where subsystem depends on applicationId (sqlbackup, vmbackup, etc.)
   * @param entity The entity
   * @returns Subsystem string
   */
  getSubsystem?(entity: T): string;

  /**
   * Create supporting infrastructure nodes
   * Optional: Some handlers (like ClientHandler) need to create additional
   * folders/containers that other entities will reference
   * @param entities Extracted entities
   * @param pathBuilder Helper to build valid paths
   * @param hostcfgId Host configuration ID
   * @param hwType Hardware type
   * @returns Array of supporting nodes to be created BEFORE main entities
   */
  createSupportingNodes?(
    entities: T[],
    pathBuilder: PathBuilder,
    hostcfgId: string,
    hwType: string
  ): ArchitectureNode[];

  /**
   * Generate performance metrics for entities
   * Creates time-series data for monitoring
   * @param apiData Raw API response data
   * @param hostcfgId Host configuration ID
   * @param timestamp Current timestamp
   * @returns Record of item_id to performance data
   */
  generatePerformance?(
    apiData: any,
    hostcfgId: string,
    timestamp: number
  ): Record<string, any>;

  /**
   * Generate configuration data for entities
   * Creates configuration records for database
   * @param apiData Raw API response data
   * @param hostcfgId Host configuration ID
   * @param timestamp Current timestamp
   * @returns Record of item_id to configuration data
   */
  generateConfiguration?(
    apiData: any,
    hostcfgId: string,
    timestamp: number
  ): Record<string, any>;

  /**
   * Generate health status items
   * Creates health status overview for monitoring
   * @param apiData Raw API response data
   * @param hostcfgId Host configuration ID
   * @returns Array of health status items
   */
  generateHealthStatus?(
    apiData: any,
    hostcfgId: string
  ): HealthStatusItem[];
}

/**
 * Health Status Item
 */
export interface HealthStatusItem {
  name: string;
  item_id: string;
  status: 'ok' | 'warning' | 'error' | 'unknown';
  data: string;
}

/**
 * Path Builder Interface
 * Responsible for converting logical paths to valid item_ids
 */
export interface PathBuilder {
  /**
   * Build a complete path from segments
   * @param segments Logical path segments (e.g., ['jobs', 'vmbackup', 'items'])
   * @returns Array of item_ids representing the full path
   */
  buildPath(segments: string[]): string[];

  /**
   * Get the hostcfg_id (root)
   */
  getHostcfgId(): string;
}

/**
 * Item ID Builder Interface
 * Responsible for generating unique item_ids
 */
export interface ItemIdBuilder {
  /**
   * Build item_id for an entity
   * Priority: GUID > natural ID > generated
   * @param entity The entity
   * @param entityType Type of entity
   * @param hostcfgId Host configuration ID
   * @returns Unique item_id
   */
  buildItemId(entity: Entity, entityType: string, hostcfgId: string): string;

  /**
   * Build item_id for infrastructure node (category, folder)
   * @param segments Path segments
   * @param hostcfgId Host configuration ID
   * @returns Unique item_id
   */
  buildInfrastructureId(segments: string[], hostcfgId: string): string;
}

/**
 * Configuration for architecture building
 */
export interface ArchitectureConfig {
  hostcfg_id: string;
  hostalias: string;
  microservice: string;
}

