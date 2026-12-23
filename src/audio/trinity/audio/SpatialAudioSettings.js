// Source: audio/src/SpatialAudioSettings.h + SpatialAudioSettings.cpp
// Hand-owned behavior port. Verify against audio/SpatialAudioSettings.json.
import { meta } from "#schema";

/**
 * Retains Carbon spatial-audio initialization defaults and getter/setter
 * semantics for manager and injected-backend use.
 *
 * Six defaults are Carbon's before audio c829659 (Wwise 2025.1 settings), which is
 * not taken yet: numberOfPrimaryRays 35, maxPathLength 1000, cpuLimitPercentage 20,
 * loadBalancingSpread 1, transmissionLoss 0.7 and enableDiffractionOnBoundaryEdges
 * true, where Carbon now has 5, 30000, 10, 9, 1 and false.
 *
 * @carbon
 */
@meta.define("SpatialAudioSettings")
export class SpatialAudioSettings
{

  /** @carbon */
  _spatialAudioGeometryEnabled = false;

  /** @carbon */
  _spatialAudioRoomsEnabled = false;

  /** @carbon */
  _movementThreshold = 100;

  /** @carbon Carbon's default before audio c829659; Carbon now has 5. */
  _numberOfPrimaryRays = 35;

  /** @carbon */
  _maxReflectionOrder = 0;

  /** @carbon */
  _maxDiffractionOrder = 4;

  /** @carbon */
  _maxEmitterRoomAuxSends = 0;

  /** @carbon */
  _diffractionOnReflectionsOrder = 0;

  /** @carbon Carbon's default before audio c829659; Carbon now has 30000. */
  _maxPathLength = 1000;

  /** @carbon Carbon's default before audio c829659; Carbon now has 10. */
  _cpuLimitPercentage = 20;

  /** @carbon Carbon's default before audio c829659; Carbon now has 9. */
  _loadBalancingSpread = 1;

  /** @carbon */
  _enableDiffractionAndTransmission = true;

  /** @carbon */
  _calcEmitterVirtualPosition = true;

  /** @carbon Carbon's default before audio c829659; Carbon now has 1. */
  _transmissionLoss = Math.fround(0.7);

  /** @carbon */
  _enableDiffraction = true;

  /** @carbon Carbon's default before audio c829659; Carbon now has false. */
  _enableDiffractionOnBoundaryEdges = true;

  /**
   * Returns whether geometry-based spatial audio is enabled.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Whether geometry-based spatial audio is enabled.
   */
  GetSpatialAudioGeometryEnabled()
  {
    return this._spatialAudioGeometryEnabled;
  }

  /**
   * Enables or disables geometry-based spatial audio.
   *
   * @implemented
   * @carbon
   * @param {boolean} value Whether geometry-based spatial audio is enabled.
   */
  SetSpatialAudioGeometryEnabled(value)
  {
    this._spatialAudioGeometryEnabled = Boolean(value);
  }

  /**
   * Carbon method GetSpatialAudioRoomsEnabled (SpatialAudioSettings.cpp:28): whether spatial audio rooms are enabled.
   *
   * @implemented
   * @carbon
   * @returns {boolean} The setting.
   */
  GetSpatialAudioRoomsEnabled()
  {
    return this._spatialAudioRoomsEnabled;
  }

  /**
   * Carbon method SetSpatialAudioRoomsEnabled (SpatialAudioSettings.cpp:29): enables or disables spatial audio rooms.
   *
   * @implemented
   * @carbon
   * @param {boolean} value The setting.
   * @returns {void}
   */
  SetSpatialAudioRoomsEnabled(value)
  {
    this._spatialAudioRoomsEnabled = value;
  }

  /**
   * Returns the movement threshold used for spatial path validation.
   *
   * @implemented
   * @carbon
   * @returns {number} The movement threshold.
   */
  GetMovementThreshold()
  {
    return this._movementThreshold;
  }

  /**
   * Sets the movement threshold used for spatial path validation.
   *
   * @implemented
   * @carbon
   * @param {number} value The movement threshold, stored as a 32-bit float.
   */
  SetMovementThreshold(value)
  {
    this._movementThreshold = Math.fround(value);
  }

  /**
   * Returns the maximum number of primary spatial-audio rays.
   *
   * @implemented
   * @carbon
   * @returns {number} The number of primary rays.
   */
  GetNumberOfPrimaryRays()
  {
    return this._numberOfPrimaryRays;
  }

  /**
   * Sets the maximum number of primary spatial-audio rays.
   *
   * @implemented
   * @carbon
   * @param {number} value The number of primary rays, truncated to a 32-bit integer.
   */
  SetNumberOfPrimaryRays(value)
  {
    this._numberOfPrimaryRays = Number(value) | 0;
  }

  /**
   * Returns the maximum reflection order.
   *
   * @implemented
   * @carbon
   * @returns {number} The maximum reflection order.
   */
  GetMaxReflectionOrder()
  {
    return this._maxReflectionOrder;
  }

  /**
   * Sets the maximum reflection order.
   *
   * @implemented
   * @carbon
   * @param {number} value The maximum reflection order, truncated to a 32-bit integer.
   */
  SetMaxReflectionOrder(value)
  {
    this._maxReflectionOrder = Number(value) | 0;
  }

  /**
   * Returns the maximum diffraction order.
   *
   * @implemented
   * @carbon
   * @returns {number} The maximum diffraction order.
   */
  GetMaxDiffractionOrder()
  {
    return this._maxDiffractionOrder;
  }

  /**
   * Sets the maximum diffraction order.
   *
   * @implemented
   * @carbon
   * @param {number} value The maximum diffraction order, truncated to a 32-bit integer.
   */
  SetMaxDiffractionOrder(value)
  {
    this._maxDiffractionOrder = Number(value) | 0;
  }

  /**
   * Returns the maximum number of emitter room auxiliary sends.
   *
   * @implemented
   * @carbon
   * @returns {number} The maximum number of emitter room auxiliary sends.
   */
  GetMaxEmitterRoomAuxSends()
  {
    return this._maxEmitterRoomAuxSends;
  }

  /**
   * Sets the maximum number of emitter room auxiliary sends.
   *
   * @implemented
   * @carbon
   * @param {number} value The maximum number of emitter room auxiliary sends, truncated to a 32-bit integer.
   */
  SetMaxEmitterRoomAuxSends(value)
  {
    this._maxEmitterRoomAuxSends = Number(value) | 0;
  }

  /**
   * Returns the diffraction order applied at reflection endpoints.
   *
   * @implemented
   * @carbon
   * @returns {number} The diffraction order at reflection endpoints.
   */
  GetDiffractionOnReflectionsOrder()
  {
    return this._diffractionOnReflectionsOrder;
  }

  /**
   * Sets the diffraction order applied at reflection endpoints.
   *
   * @implemented
   * @carbon
   * @param {number} value The diffraction order at reflection endpoints, truncated to a 32-bit integer.
   */
  SetDiffractionOnReflectionsOrder(value)
  {
    this._diffractionOnReflectionsOrder = Number(value) | 0;
  }

  /**
   * Returns the maximum spatial-audio path length.
   *
   * @implemented
   * @carbon
   * @returns {number} The maximum path length.
   */
  GetMaxPathLength()
  {
    return this._maxPathLength;
  }

  /**
   * Sets the maximum spatial-audio path length.
   *
   * @implemented
   * @carbon
   * @param {number} value The maximum path length, stored as a 32-bit float.
   */
  SetMaxPathLength(value)
  {
    this._maxPathLength = Math.fround(value);
  }

  /**
   * Returns the targeted spatial-audio CPU percentage.
   *
   * @implemented
   * @carbon
   * @returns {number} The targeted CPU percentage.
   */
  GetCPULimitPercentage()
  {
    return this._cpuLimitPercentage;
  }

  /**
   * Sets the targeted spatial-audio CPU percentage.
   *
   * @implemented
   * @carbon
   * @param {number} value The targeted CPU percentage, stored as a 32-bit float.
   */
  SetCPULimitPercentage(value)
  {
    this._cpuLimitPercentage = Math.fround(value);
  }

  /**
   * Returns the number of frames used for load balancing.
   *
   * @implemented
   * @carbon
   * @returns {number} The number of frames used for load balancing.
   */
  GetLoadBalancingSpread()
  {
    return this._loadBalancingSpread;
  }

  /**
   * Sets the number of frames used for load balancing.
   *
   * @implemented
   * @carbon
   * @param {number} value The number of frames used for load balancing, truncated to a 32-bit integer.
   */
  SetLoadBalancingSpread(value)
  {
    this._loadBalancingSpread = Number(value) | 0;
  }

  /**
   * Returns whether geometric diffraction and transmission are enabled.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Whether geometric diffraction and transmission are enabled.
   */
  GetEnableDiffractionAndTransmission()
  {
    return this._enableDiffractionAndTransmission;
  }

  /**
   * Enables or disables geometric diffraction and transmission.
   *
   * @implemented
   * @carbon
   * @param {boolean} value Whether geometric diffraction and transmission are enabled.
   */
  SetEnableDiffractionAndTransmission(value)
  {
    this._enableDiffractionAndTransmission = Boolean(value);
  }

  /**
   * Returns whether Wwise calculates emitter virtual positions.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Whether emitter virtual positions are calculated.
   */
  GetCalcEmitterVirtualPosition()
  {
    return this._calcEmitterVirtualPosition;
  }

  /**
   * Enables or disables Wwise emitter virtual-position calculation.
   *
   * @implemented
   * @carbon
   * @param {boolean} value Whether emitter virtual positions are calculated.
   */
  SetCalcEmitterVirtualPosition(value)
  {
    this._calcEmitterVirtualPosition = Boolean(value);
  }

  /**
   * Returns the geometry surface transmission loss.
   *
   * @implemented
   * @carbon
   * @returns {number} The surface transmission loss.
   */
  GetTransmissionLoss()
  {
    return this._transmissionLoss;
  }

  /**
   * Sets geometry surface transmission loss, clamped to the Carbon range.
   *
   * @implemented
   * @carbon
   * @param {number} value The surface transmission loss, clamped to 0..1 and stored as a 32-bit float.
   */
  SetTransmissionLoss(value)
  {
    this._transmissionLoss = Math.max(0, Math.min(1, Math.fround(value)));
  }

  /**
   * Returns whether geometry diffraction is enabled.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Whether geometry diffraction is enabled.
   */
  GetEnableDiffraction()
  {
    return this._enableDiffraction;
  }

  /**
   * Enables or disables geometry diffraction.
   *
   * @implemented
   * @carbon
   * @param {boolean} value Whether geometry diffraction is enabled.
   */
  SetEnableDiffraction(value)
  {
    this._enableDiffraction = Boolean(value);
  }

  /**
   * Returns whether geometry boundary-edge diffraction is enabled.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Whether boundary-edge diffraction is enabled.
   */
  GetEnableDiffractionOnBoundaryEdges()
  {
    return this._enableDiffractionOnBoundaryEdges;
  }

  /**
   * Enables or disables geometry boundary-edge diffraction.
   *
   * @implemented
   * @carbon
   * @param {boolean} value Whether boundary-edge diffraction is enabled.
   */
  SetEnableDiffractionOnBoundaryEdges(value)
  {
    this._enableDiffractionOnBoundaryEdges = Boolean(value);
  }

  /**
   * Carbon method PopulateInitSettings, mapped to a plain Wwise-shaped object.
   *
   * @adapted AkSpatialAudioInitSettings is represented by a caller-owned plain JavaScript
   *   object.
   * @carbon
   * @param {object} out The object that receives the Wwise-named fields.
   * @returns {object} `out`.
   */
  PopulateInitSettings(out)
  {
    out.fMovementThreshold = this._movementThreshold;
    out.uNumberOfPrimaryRays = this._numberOfPrimaryRays >>> 0;
    out.uMaxReflectionOrder = this._maxReflectionOrder >>> 0;
    out.uMaxDiffractionOrder = this._maxDiffractionOrder >>> 0;
    out.uMaxEmitterRoomAuxSends = this._maxEmitterRoomAuxSends >>> 0;
    out.uDiffractionOnReflectionsOrder = this._diffractionOnReflectionsOrder >>> 0;
    out.fMaxPathLength = this._maxPathLength;
    out.fCPULimitPercentage = this._cpuLimitPercentage;
    out.uLoadBalancingSpread = this._loadBalancingSpread >>> 0;
    out.bEnableGeometricDiffractionAndTransmission = this._enableDiffractionAndTransmission;
    out.bCalcEmitterVirtualPosition = this._calcEmitterVirtualPosition;
    return out;
  }

}
