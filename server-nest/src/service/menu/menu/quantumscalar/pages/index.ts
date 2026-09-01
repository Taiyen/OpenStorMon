// ============================================================================
// QUANTUM SCALAR PAGES INDEX
// ============================================================================

// Physical Library Pages
export * from './physicallibrary/QuantumScalarPhysicallibraryConfigurationPage';

// Drive Pages
export * from './drives/QuantumScalarDrivesutilizationPage';

// Cartridge Pages - New Unified Page
export * from './cartridges/QuantumScalarCartridgesconfigurationPage';

// Re-export existing pages for compatibility
export * from './device/QuantumScalarDevicecapacityPage';
export * from './device/QuantumScalarDeviceconfigurationPage';
export * from './device/QuantumScalarDevicehealthstatusPage';
export * from './device/QuantumScalarDeviceoverviewPage';

export * from './logicallibrary/QuantumScalarLogicallibraryconfigurationPage';
export * from './logicallibrary/QuantumScalarLogicallibrarycapacityPage';
export * from './logicallibraries/QuantumScalarLogicallibrariescapacityPage';
export * from './logicallibraries/QuantumScalarLogicallibrariesconfigurationPage';

export * from './drives/QuantumScalarDrivesconfigurationPage';
export * from './drives/QuantumScalarDrivePage';

export * from './slots/QuantumScalarSlotsConfigurationPage';
export * from './slots/QuantumScalarLogicallibraryslotsPage';

// Legacy cartridge pages removed - replaced by unified QuantumScalarCartridgesconfigurationPage

export * from './events/QuantumScalarEventsallPage';
export * from './accessors/QuantumScalarRoboticaccessorsconfigurationPage';
export * from './health/QuantumScalarHealthstatusPage';
