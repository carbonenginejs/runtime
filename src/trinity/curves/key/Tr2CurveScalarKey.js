// Source: trinity/trinity/Curves/Tr2CurveScalar.h
// Source: trinity/trinity/Curves/Tr2CurveScalar.cpp
import { meta, type } from "#schema";
import { Tr2CurveInterpolation, Tr2CurveTangentType } from "../enums.js";


/**
 * Native plain structure represented as a registered JavaScript data record.
 * One key of a Tr2CurveScalar: a time in seconds, a value, its left and right
 * tangents in value units per unit time, the interpolation used to reach the
 * next key, and the tangent-type rule that maintains the tangents.
 * Native 64-bit size 20; offsets and storage types: trinity/trinity/
 * Curves/Tr2CurveScalar.h:54-70; Curves/Tr2CurveScalar.cpp:12-21.
 *
 * @carbon
 */
@meta.define({
  name: "Tr2CurveScalarKey",
  members: [
    [ meta.ATTR, "time", meta.PERSIST ],
    [ meta.ATTR, "value", meta.PERSIST ],
    [ meta.ATTR, "leftTangent", meta.PERSIST ],
    [ meta.ATTR, "rightTangent", meta.PERSIST ],
    [ meta.ATTR, "id", meta.PERSIST ],
    [ meta.ATTR, "interpolation", meta.PERSIST ],
    [ meta.ATTR, "tangentType", meta.PERSIST ]
  ]
})
@meta.struct.define({ size: 20 })
export class Tr2CurveScalarKey
{
  /**
   * Key position on the curve's local timeline, in seconds.
   * @type {number}
   * @carbon
   */
  @meta.struct.FLOAT32_1(0)
  time = 0;

  /**
   * Scalar value at this key, in units chosen by the curve's consumer.
   * @type {number}
   * @carbon
   */
  @meta.struct.FLOAT32_1(4)
  value = 0;

  /**
   * Incoming slope in value units per second of local curve time.
   * @type {number}
   * @carbon
   */
  @meta.struct.FLOAT32_1(8)
  leftTangent = 0;

  /**
   * Outgoing slope in value units per second of local curve time.
   * @type {number}
   * @carbon
   */
  @meta.struct.FLOAT32_1(12)
  rightTangent = 0;

  /**
   * Unsigned 16-bit key identifier used by the editor.
   * @type {number}
   * @carbon
   */
  @meta.struct.USHORT_1(16)
  id = 0;

  /**
   * Tr2CurveInterpolation value selecting interpolation for the following segment.
   * @type {number}
   * @carbon
   */
  @meta.struct.UBYTE_1(18)
  @type.enum("trinity.Tr2CurveInterpolation")
  interpolation = Tr2CurveInterpolation.HERMITE;

  /**
   * Tr2CurveTangentType value controlling automatic, joined or independent tangents.
   * @type {number}
   * @carbon
   */
  @meta.struct.UBYTE_1(19)
  @type.enum("trinity.Tr2CurveTangentType")
  tangentType = Tr2CurveTangentType.AUTO_CLAMP;
}
