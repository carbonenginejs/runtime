import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Utilities/Range.h
// Source: trinity/trinity/Utilities/Range.cpp
// Source: trinity/trinity/Utilities/Range_Blue.cpp
import { type } from "#schema";


/**
 * A center point with a lower and an upper range point, optionally kept
 * symmetric about the center, and clamped for display against separate slider
 * bounds. Native Range derives only from IRoot and maps its own interface.
 * Read-only property order follows Range_Blue.cpp; none are persistent.
 * The two range points are derived on read, as Carbon's getters do, and exposed as
 * properties over them. Number arithmetic (rather than native float intermediates)
 * is a retained adapter.
 */
@be.define({
  name: "Range",
  // Range.h:7-8: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // Range_Blue.cpp:10-18, in Carbon's order.
  members: [
    [ be.PROP_RO, "centerPoint" ],
    [ be.PROP_RO, "minRangePoint" ],
    [ be.PROP_RO, "maxRangePoint" ],
    [ be.PROP_RO, "isUniform" ]
  ]
})
export class Range extends IRoot
{
  /**
   * Reference point from which both range distances are measured, in the
   * caller's range units. SetCenterPoint moves the endpoints with it.
   * @type {number}
   * Carbon: MAP_PROPERTY_READONLY (trinity/trinity/Utilities/Range_Blue.cpp:15); getter GetCenterPoint only reads m_centerPoint.
   */
  @type.float32
  centerPoint = 0;

  /**
   * Symmetry mode used by range setters to mirror endpoint edits around
   * centerPoint. Assigning this field directly does not rebalance the endpoints.
   * @type {boolean}
   * Carbon: MAP_PROPERTY_READONLY (trinity/trinity/Utilities/Range_Blue.cpp:18); getter GetIsUniform only reads m_isUniform.
   */
  @type.boolean
  isUniform = true;

  /** @carbon */
  _minRange = 0;

  /** @carbon */
  _maxRange = 0;

  /** @carbon */
  _sliderRangeMin = 0;

  /** @carbon */
  _sliderRangeMax = 0;

  /**
   * Moves the range while preserving both distances from its center.
   *
   * @implemented
   * @param {number} value The new center point.
   * @carbon
   */
  SetCenterPoint(value)
  {
    const delta = value - this.centerPoint;
    this.centerPoint = value;
    this._minRange += delta;
    this._maxRange += delta;
  }

  /**
   * Configures the symmetric range and its slider bounds.
   *
   * @implemented
   * @param {number} rangeCenterPoint The center point.
   * @param {number} rangeDeltaFromCenter The distance of both range points from the center.
   * @param {number} sliderMin The lower slider bound.
   * @param {number} sliderMax The upper slider bound.
   * @carbon
   */
  Setup(rangeCenterPoint, rangeDeltaFromCenter, sliderMin, sliderMax)
  {
    this.centerPoint = rangeCenterPoint;
    this._minRange = this.centerPoint - rangeDeltaFromCenter;
    this._maxRange = this.centerPoint + rangeDeltaFromCenter;
    this._sliderRangeMin = sliderMin;
    this._sliderRangeMax = sliderMax;
  }

  /**
   * Sets the lower range point and mirrors it when uniform.
   *
   * @implemented
   * @param {number} value The lower range point, limited to at most the center point.
   * @carbon
   */
  SetMinRangePoint(value)
  {
    this._minRange = Math.min(value, this.centerPoint);
    if (this.isUniform)
    {
      this._maxRange = this.centerPoint + (this.centerPoint - this._minRange);
    }
  }

  /**
   * Sets the upper range point and mirrors it when uniform.
   *
   * @implemented
   * @param {number} value The upper range point, limited to at least the center point.
   * @carbon
   */
  SetMaxRangePoint(value)
  {
    this._maxRange = Math.max(value, this.centerPoint);
    if (this.isUniform)
    {
      this._minRange = this.centerPoint - (this._maxRange - this.centerPoint);
    }
  }

  /**
   * Returns the point both range points are measured from.
   *
   * @implemented
   * @returns {number} The center point.
   * @carbon
   */
  GetCenterPoint()
  {
    return this.centerPoint;
  }

  /**
   * Preserves Carbon's exact lower-bound comparison behavior.
   *
   * @implemented
   * @returns {number} The smaller of the lower range point and the lower slider bound.
   * @carbon
   */
  GetMinRangePoint()
  {
    return Math.min(this._minRange, this._sliderRangeMin);
  }

  /**
   * minRangePoint (MAP_PROPERTY_READONLY): Carbon's property over GetMinRangePoint, which the macro calls.
   * Carbon: MAP_PROPERTY_READONLY (trinity/trinity/Utilities/Range_Blue.cpp:16).
   *
   * @implemented
   * @returns {number} The smaller of the lower range point and the lower slider bound.
   */
  @type.float32
  get minRangePoint()
  {
    return this.GetMinRangePoint();
  }

  /**
   * Returns the upper range point after Carbon's clamp, which is a min against
   * the slider maximum, not a max (Range.cpp:68-71).
   *
   * @implemented
   * @returns {number} The smaller of the upper range point and the upper slider bound.
   * @carbon
   */
  GetMaxRangePoint()
  {
    return Math.min(this._maxRange, this._sliderRangeMax);
  }

  /**
   * maxRangePoint (MAP_PROPERTY_READONLY): Carbon's property over GetMaxRangePoint, which the macro calls.
   * Carbon: MAP_PROPERTY_READONLY (trinity/trinity/Utilities/Range_Blue.cpp:17).
   *
   * @implemented
   * @returns {number} The smaller of the upper range point and the upper slider bound.
   */
  @type.float32
  get maxRangePoint()
  {
    return this.GetMaxRangePoint();
  }

  /**
   * Flips symmetric mode, and when turning it on collapses both sides to the
   * smaller of the two distances from the center.
   *
   * @implemented
   * @carbon
   */
  ToggleIsUniform()
  {
    this.isUniform = !this.isUniform;
    if (this.isUniform)
    {
      this.FixUniformity();
    }
  }

  /**
   * Sets symmetric mode, fixing up the range points immediately when enabling
   * it.
   *
   * @implemented
   * @param {boolean} value True to keep the range symmetric.
   * @carbon
   */
  SetIsUniform(value)
  {
    this.isUniform = value;
    if (this.isUniform)
    {
      this.FixUniformity();
    }
  }

  /**
   * Makes the range symmetric by adopting the smaller of the two distances from
   * the center on both sides, so uniformity narrows rather than widens.
   *
   * @implemented
   * @carbon
   */
  FixUniformity()
  {
    const minRangeDelta = this.centerPoint - this._minRange;
    const maxRangeDelta = this._maxRange - this.centerPoint;
    const newDelta = Math.min(minRangeDelta, maxRangeDelta);
    this.SetMinRangePoint(this.centerPoint - newDelta);
    this.SetMaxRangePoint(this.centerPoint + newDelta);
  }

  /**
   * Reports whether the two range points are being kept symmetric about the
   * center.
   *
   * @implemented
   * @returns {boolean} True in symmetric mode.
   * @carbon
   */
  GetIsUniform()
  {
    return this.isUniform;
  }

  /**
   * Stores the lower slider bound; the range point getters clamp against it
   * when read.
   *
   * @implemented
   * @param {number} value The lower slider bound.
   * @carbon
   */
  SetSliderMin(value)
  {
    this._sliderRangeMin = value;
  }

  /**
   * Stores the upper slider bound; the range point getters clamp against it
   * when read.
   *
   * @implemented
   * @param {number} value The upper slider bound.
   * @carbon
   */
  SetSliderMax(value)
  {
    this._sliderRangeMax = value;
  }

  /**
   * Returns the lower slider bound used when clamping the exposed range points.
   *
   * @implemented
   * @returns {number} The lower slider bound.
   * @carbon
   */
  GetSliderMin()
  {
    return this._sliderRangeMin;
  }

  /**
   * Returns the upper slider bound used when clamping the exposed range points.
   *
   * @implemented
   * @returns {number} The upper slider bound.
   * @carbon
   */
  GetSliderMax()
  {
    return this._sliderRangeMax;
  }
}
