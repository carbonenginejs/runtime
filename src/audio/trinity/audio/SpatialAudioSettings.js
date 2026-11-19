// Source: audio/src/SpatialAudioSettings.h + SpatialAudioSettings.cpp
// Hand-owned behavior port. Verify against audio/SpatialAudioSettings.json.
import { meta } from "#schema";

/**
 * Retains Carbon spatial-audio initialization defaults and getter/setter
 * semantics for manager and injected-backend use.
 *
 * @carbon
 */
@meta.define("SpatialAudioSettings")
export class SpatialAudioSettings
{

  /** @carbon */
  _spatialAudioGeometryEnabled = false;

  /** @carbon */
  _movementThreshold = 100;

  /** @carbon */
  _numberOfPrimaryRays = 35;

  /** @carbon */
  _maxReflectionOrder = 0;

  /** @carbon */
  _maxDiffractionOrder = 4;

  /** @carbon */
  _maxEmitterRoomAuxSends = 0;

  /** @carbon */
  _diffractionOnReflectionsOrder = 0;

  /** @carbon */
  _maxPathLength = 1000;

  /** @carbon */
  _cpuLimitPercentage = 20;

  /** @carbon */
  _loadBalancingSpread = 1;

  /** @carbon */
  _enableDiffractionAndTransmission = true;

  /** @carbon */
  _calcEmitterVirtualPosition = true;

  /** @carbon */
  _transmissionLoss = Math.fround(0.7);

  /** @carbon */
  _enableDiffraction = true;

  /** @carbon */
  _enableDiffractionOnBoundaryEdges = true;

  /**
   * Returns whether geometry-based spatial audio is enabled.
   *
   * @implemented
   * @carbon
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
   */
  SetSpatialAudioGeometryEnabled(value)
  {
    this._spatialAudioGeometryEnabled = Boolean(value);
  }

  /**
   * Returns the movement threshold used for spatial path validation.
   *
   * @implemented
   * @carbon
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
