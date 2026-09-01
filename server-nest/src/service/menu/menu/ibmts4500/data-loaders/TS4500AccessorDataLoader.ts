import { TapeLibraryRepository } from '../../tapelibrary/repositories/TapeLibraryRepository';
import { TapeLibraryConfigurationHelper as Helper } from '../../tapelibrary/helpers/TapeLibraryConfigurationHelper';

export class TS4500AccessorDataLoader {
  private repository: TapeLibraryRepository;

  constructor(repository: TapeLibraryRepository) {
    this.repository = repository;
  }

  async loadAllByParentDevice(parentDeviceId: string): Promise<Record<string, any>> {

    const accessorIds = await this.repository.getItemIdsBySubsystem(parentDeviceId, 'accessor');
    //console.log('[TS4500AccessorDataLoader] accessorIds', accessorIds);
    if (!accessorIds || accessorIds.length === 0) return {};
    const propsByItem = await this.repository.getPropertiesForItems(accessorIds);
    //console.log('[TS4500AccessorDataLoader] propsByItem', propsByItem);

    return Object.entries(propsByItem).map(([id, obj]) => this.parse(id, obj as Record<string, any>));
  }

  private parse(itemId: string, obj: Record<string, any>): any {
    const movement = obj?.movementStatistics || {};
    const perf = obj?.performanceMetrics || {};
    const grip = obj?.gripperAnalysis || {};
    const balance = grip?.gripperBalance || {};

    return {
      itemId,
      timestamp: obj?.timestamp,
      location: obj?.location,
      state: obj?.state,
      type: obj?.type,
      cartridgeAccess: obj?.cartridgeAccess,
      driveAccess: obj?.driveAccess,
      cartridgeAccessDescription: obj?.cartridgeAccessDescription,
      driveAccessDescription: obj?.driveAccessDescription,
      velocityScalingPivot: Helper.parseNumber(obj?.velocityScalingPivot ?? obj?.velocitySettings?.velocityScalingPivot, 0),
      velocityScalingXY: Helper.parseNumber(obj?.velocityScalingXY ?? obj?.velocitySettings?.velocityScalingXY, 0),
      barCodeScans: Helper.parseNumber(obj?.barCodeScans ?? movement?.barCodeScans, 0),
      getsGripper1: Helper.parseNumber(obj?.getsGripper1 ?? movement?.getsGripper1, 0),
      getsGripper2: Helper.parseNumber(obj?.getsGripper2 ?? movement?.getsGripper2, 0),
      putsGripper1: Helper.parseNumber(obj?.putsGripper1 ?? movement?.putsGripper1, 0),
      putsGripper2: Helper.parseNumber(obj?.putsGripper2 ?? movement?.putsGripper2, 0),
      totalMoves: Helper.parseNumber(obj?.totalMoves ?? movement?.totalMoves, 0),
      totalTravel: Helper.parseNumber(obj?.totalTravel ?? movement?.totalTravel, 0),
      totalOperations: Helper.parseNumber(obj?.totalOperations ?? perf?.totalOperations, 0),
      totalTravelDistance: Helper.parseNumber(obj?.totalTravelDistance ?? perf?.totalTravelDistance, 0),
      avgOperationsPerDay: Helper.parseNumber(obj?.avgOperationsPerDay ?? perf?.averageOperationsPerDay, 0),
      avgTravelPerDay: Helper.parseNumber(obj?.avgTravelPerDay ?? perf?.averageTravelPerDay, 0),
      operationalEfficiency: Helper.parseNumber(obj?.operationalEfficiency ?? perf?.operationalEfficiency, 0),
      gripper1Active: grip?.gripper1Active ?? obj?.gripper1Active ?? false,
      gripper2Active: grip?.gripper2Active ?? obj?.gripper2Active ?? false,
      bothGrippersOperational: grip?.bothGrippersOperational ?? obj?.bothGrippersOperational ?? false,
      gripper1Percentage: Helper.parseNumber(obj?.gripper1Percentage ?? balance?.gripper1Percentage, 0),
      gripper2Percentage: Helper.parseNumber(obj?.gripper2Percentage ?? balance?.gripper2Percentage, 0),
      imbalancePercentage: Helper.parseNumber(obj?.imbalancePercentage ?? balance?.imbalancePercentage, 0),
    };
  }
}


