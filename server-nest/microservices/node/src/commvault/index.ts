/**
 * Commvault Module - Main Export
 * Modern OOP Architecture System
 */

// Base interfaces and types
export * from './base/ArchitectureInterfaces';
export * from './base/BaseEntityHandler';

// Builders
export { PathBuilderImpl, PathBuilder } from './builders/PathBuilder';
export { ItemIdBuilderImpl, ItemIdBuilder } from './builders/ItemIdBuilder';
export { InfrastructureBuilder } from './builders/InfrastructureBuilder';

// Handlers
export { JobHandler } from './handlers/JobHandler';
export { ClientHandler } from './handlers/ClientHandler';
export { EventHandler } from './handlers/EventHandler';
export { AlertHandler } from './handlers/AlertHandler';
export { MediaAgentHandlerV4 } from './handlers/MediaAgentHandlerV4';
export { StoragePoolHandler } from './handlers/StoragePoolHandler';
export { LibraryHandler } from './handlers/LibraryHandler';
export { InstanceHandler } from './handlers/InstanceHandler';
export { AgentHandler } from './handlers/AgentHandler';

// Entities
export * from './handlers/entities/JobEntity';

// Manager
export { CommvaultArchitectureManager, CommvaultData } from './managers/CommvaultArchitectureManager';
export { CommvaultHealthManager } from './managers/CommvaultHealthManager';
export { CommvaultPerformanceManager } from './managers/CommvaultPerformanceManager';
export { CommvaultConfigurationManager } from './managers/CommvaultConfigurationManager';
export * from './base/CommvaultComponentHandler';

