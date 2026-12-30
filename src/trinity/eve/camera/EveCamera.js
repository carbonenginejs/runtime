import { BeClasses } from "#exposure/registry";

import { exposure as be } from "#be";
import { random as carbonRandom } from "#math/random";
// Source: trinity/trinity/Eve/EveCamera.h
import { IsMatch, CcpTime } from "#blue";
import { INotify } from "#exposure/interfaces/INotify";
//   trinity/trinity/Eve/EveCamera.cpp
//   trinity/trinity/Eve/EveCamera_Blue.cpp
import { type } from "#schema";
import * as CcpLog from "#logging";
import { fromYawPitchRollCarbon, quat } from "#math/quat";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { Tr2CurveScalar } from "../../curves/curve/Tr2CurveScalar.js";
import { Tr2CurveInterpolation, Tr2CurveTangentType } from "../../curves/enums.js";
import { TriProjection } from "../../core/view/TriProjection.js";
import { TriView } from "../../core/view/TriView.js";


function createDefaultZoomCurve()
{
  const curve = new Tr2CurveScalar();
  curve.AddKey(0, Math.PI / 2, Tr2CurveInterpolation.HERMITE, 0, -11, Tr2CurveTangentType.FREE_SPLIT);
  curve.AddKey(0.225, 0.8, Tr2CurveInterpolation.HERMITE, 0, -9, Tr2CurveTangentType.FREE_SPLIT);
  curve.AddKey(0.45, 0.1, Tr2CurveInterpolation.HERMITE, 0, 20, Tr2CurveTangentType.FREE_SPLIT);
  curve.AddKey(0.675, Math.PI / 2, Tr2CurveInterpolation.HERMITE, 0, 0, Tr2CurveTangentType.FREE_SPLIT);
  return curve;
}

function cutoffYawPitch(value, speed)
{
  return Math.abs(value - speed) < 0.0001 ? speed : value;
}

function isFiniteVector(value)
{
  return Number.isFinite(value[0]) && Number.isFinite(value[1]) && Number.isFinite(value[2]);
}


function quaternionToYawPitchRoll(out, value)
{
  let y = 2 * (value[0] * value[3] - value[2] * value[1]);
  const w = Math.sqrt(Math.max(1 - y * y, 0));
  const gamma = Math.SQRT1_2 / Math.sqrt(w + 1);
  y = Math.max(-1, Math.min(1, y));
  out[1] = Math.asin(y);

  const pitchX = y * gamma;
  const pitchW = (w + 1) * gamma;
  if (Math.abs(Math.abs(y) - 1) < 0.00001)
  {
    const combinedZ = value[2] * pitchW - value[1] * pitchX;
    const combinedW = value[3] * pitchW + value[0] * pitchX;
    let roll = 2 * Math.acos(Math.max(-1, Math.min(1, combinedW)));
    if (roll > Math.PI) roll -= Math.PI * 2;
    if (combinedZ > 0) roll = -roll;
    out[0] = 0;
    out[2] = -roll;
    return out;
  }

  const denominator = 1 / (pitchX * pitchX - pitchW * pitchW);
  const yawRollX = (value[3] * pitchX - value[0] * pitchW) * denominator;
  let yawRollY = -(value[2] * pitchX + value[1] * pitchW) * denominator;
  const yawRollZ = -(value[2] * pitchW + value[1] * pitchX) * denominator;
  let yawRollW = (value[0] * pitchX - value[3] * pitchW) * denominator;
  const divisor = Math.sqrt(yawRollW * yawRollW + yawRollZ * yawRollZ);
  const rollGamma = divisor === 0 ? 0 : 1 / divisor;
  const rollConW = Math.max(-1, Math.min(1, yawRollW * rollGamma));
  let roll = 2 * Math.acos(rollConW);
  if (roll > Math.PI) roll -= Math.PI * 2;
  if (yawRollZ < 0) roll = -roll;
  yawRollY = (yawRollX * yawRollZ + yawRollY * yawRollW) * rollGamma;
  yawRollW = (yawRollZ * yawRollZ + yawRollW * yawRollW) * rollGamma;
  let yaw = Math.asin(Math.max(-1, Math.min(1, yawRollY)));
  if (yawRollW < 0) yaw = Math.PI - yaw;
  if (yaw < 0) yaw += Math.PI;
  out[0] = yaw * 2;
  out[2] = roll;
  return out;
}

function writePerspectiveOffCenter(out, left, right, bottom, top, near, far)
{
  out.fill(0);
  out[0] = 2 * near / (right - left);
  out[5] = -2 * near / (bottom - top);
  out[8] = 1 + 2 * left / (right - left);
  out[9] = -1 - 2 * top / (bottom - top);
  out[10] = far / (near - far);
  out[11] = -1;
  out[14] = near * far / (near - far);
  return out;
}

const CAMERA_PARENT_POSITION = vec3.create();
const CAMERA_TRANSLATION = vec3.create();
const CAMERA_POSITION = vec3.create();
const CAMERA_INTEREST = vec3.create();
const CAMERA_TO_INTEREST = vec3.create();
const CAMERA_EXTENDED_INTEREST = vec3.create();
const CAMERA_SIDE = vec3.create();
const CAMERA_UP = vec3.create();
const CAMERA_TRACK_POSITION = vec3.create();
const CAMERA_TRACK_LOCAL = vec3.create();
const CAMERA_REAL_UP = vec3.create();
const CAMERA_LOOK_AT_LENGTH = vec3.create();
const CAMERA_VIEW = mat4.create();
const CAMERA_INTEREST_VIEW = mat4.create();
const CAMERA_INTEREST_ROTATION = mat4.create();
const CAMERA_INVERSE_ROTATION = quat.create();
const CAMERA_YAW_PITCH_ROLL = new Float64Array(3);

/** Carbon's orbit camera and its CPU-side view/projection state. */
@be.define({
  notOwned: [
    "errorHandler",
    "audio2Listener",
    "interest",
    "parent"
  ],
  name: "EveCamera",
  // EveCamera.h:20: the C++ base list, in Carbon's order.
  inherit: [ INotify ],
  // EveCamera_Blue.cpp:10-341, in Carbon's order.
  interfaces: [ INotify ],
  members: [
    [ be.ATTR, "parent", be.READWRITE ],
    [ be.ATTR, "audio2Listener", be.READWRITE ],
    [ be.ATTR, "translationFromParent", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rotationAroundParent", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "interest", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "rotationOfInterest", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "minPitch", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "maxPitch", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "minYaw", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "maxYaw", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "alignment", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "fieldOfView", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "frontClip", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "backClip", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "friction", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "idleMove", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "idleScale", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "idleSpeed", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "noise", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "noiseScale", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "noiseDamp", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "noiseCurve", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "noiseScaleCurve", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "noiseDampCurve", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "maxSpeed", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "update", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "pos", be.READ | be.PERSIST ],
    [ be.ATTR, "intr", be.READ | be.PERSIST ],
    [ be.ATTR, "viewVec", be.READ ],
    [ be.ATTR, "rightVec", be.READ ],
    [ be.ATTR, "upVec", be.READ ],
    [ be.ATTR, "zoomCurve", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "centerOffset", be.READWRITE ],
    [ be.ATTR, "extraTranslation", be.READWRITE ],
    [ be.ATTR, "useExtraTranslation", be.READWRITE ],
    [ be.ATTR, "pitch", be.READ | be.PERSIST ],
    [ be.ATTR, "yaw", be.READ | be.PERSIST ],
    [ be.ATTR, "errorHandler", be.READWRITE ],
    [ be.METHOD, "SetRotationOnOrbit", be.WRAP ],
    [ be.METHOD, "SetOrbit", be.WRAP ],
    [ be.ATTR, "projectionMatrix", be.READWRITE ],
    [ be.ATTR, "viewMatrix", be.READ ],
    [ be.METHOD, "OrbitParent", be.WRAP ],
    [ be.METHOD, "RotateOnOrbit", be.WRAP ],
    [ be.METHOD, "Dolly", be.WRAP ],
    [ be.METHOD, "Zoom", be.WRAP_OPTIONAL_ARGS, 1 ],
    [ be.METHOD, "ResetStartTime", be.WRAP ]
  ]
})
export class EveCamera extends INotify
{

  /** @carbon */
  _failedLastFrame = false;

  /** @carbon */
  _idleTheta = 0;



  /** @carbon */
  _maxNoise = 80;

  /** m_NoisexN (float): the noise's x offset, a damped random walk within `_maxNoise`. @carbon */
  _noiseX = 0;

  /** m_NoiseyN (float): the noise's y offset, a damped random walk within `_maxNoise`. @carbon */
  _noiseY = 0;

  /** @carbon */
  _pitchInt = 0;

  /** @carbon */
  _pitchIntSpeed = 0;

  /** @carbon */
  _pitchSpeed = 0;

  /** m_start (Be::Time): the scene time of the first update, which the noise curves are timed from. @carbon */
  _startTime = 0;

  /** @carbon */
  _time = 0;

  /** @carbon */
  _trackInterest = false;

  /** @carbon */
  _yawInt = 0;

  /** @carbon */
  _yawIntSpeed = 0;

  /** @carbon */
  _yawSpeed = 0;

  /** @carbon */
  _zoomKey = 0;

  /** @carbon */
  _zoomTime = 0;

  /**
   * Ours, JavaScript only (not exposed to Blue): true asks the caller to run
   * StableUpdate instead of Update, for a camera far from the origin.
   * @type {boolean}
   */
  stableView = false;

  /** m_errorListener (IBlueEventListenerPtr) [READWRITE] */
  @type.object.ref("IBlueEventListener")
  errorHandler = null;

  /** m_noiseScale (float) [READWRITE, PERSIST] */
  @type.float32
  noiseScale = 1;

  /** m_audio2Listener (IBluePlacementObserverPtr) [READWRITE] */
  @type.object.ref("IBluePlacementObserver")
  audio2Listener = null;

  /** m_noise (bool) [READWRITE, PERSIST] */
  @type.boolean
  noise = false;

  /** m_projectionCenterOffset (float) [READWRITE] */
  @type.float32
  centerOffset = 0;

  /** m_pitch (float) [READ, PERSIST] */
  @type.float32
  pitch = 0;

  /** m_yaw (float) [READ, PERSIST] */
  @type.float32
  yaw = 0;

  /** m_extraParentTranslation (Vector3) [READWRITE] */
  @type.vec3
  extraTranslation = vec3.create();

  /** m_idleSpeed (float) [READWRITE, PERSIST] */
  @type.float32
  idleSpeed = 0.8;

  /** m_noiseDamp (float) [READWRITE, PERSIST] */
  @type.float32
  noiseDamp = 1.1;

  /** m_pos (Vector3) [READ, PERSIST] */
  @type.vec3
  pos = vec3.create();

  /** m_intr (Vector3) [READ, PERSIST] */
  @type.vec3
  intr = vec3.create();

  /** m_viewVec (Vector3) [READ] */
  @type.vec3
  viewVec = vec3.create();

  /** m_rightVec (Vector3) [READ] */
  @type.vec3
  rightVec = vec3.create();

  /** m_upVec (Vector3) [READ] */
  @type.vec3
  upVec = vec3.create();

  /** m_rotationAroundParent (Quaternion) [READWRITE, NOTIFY, PERSIST] */


  @type.quat
  rotationAroundParent = quat.create();

  /** m_interestTranslationCurve (ITriVectorFunctionPtr) [READWRITE, NOTIFY] */
  @type.object.ref("ITriVectorFunction")
  interest = null;

  /** m_rotationOfInterest (Quaternion) [READWRITE, PERSIST, NOTIFY] */


  @type.quat
  rotationOfInterest = quat.create();

  /** m_fieldOfView (float) [READWRITE, PERSIST] */
  @type.float32
  fieldOfView = Math.PI / 2;

  /** m_frontClip (float) [READWRITE, PERSIST] */
  @type.float32
  frontClip = 10;

  /** m_backClip (float) [READWRITE, PERSIST] */
  @type.float32
  backClip = 10000000;

  /** m_friction (float) [READWRITE, PERSIST] */
  @type.float32
  friction = 7;

  /** m_noiseCurve (ITriScalarFunctionPtr) [READWRITE, PERSIST] */
  @type.object.ref("ITriScalarFunction")
  noiseCurve = null;

  /** m_noiseScaleCurve (ITriScalarFunctionPtr) [READWRITE, PERSIST] */
  @type.object.ref("ITriScalarFunction")
  noiseScaleCurve = null;

  /** m_noiseDampCurve (ITriScalarFunctionPtr) [READWRITE, PERSIST] */
  @type.object.ref("ITriScalarFunction")
  noiseDampCurve = null;

  /** m_maxSpeed (float) [READWRITE, PERSIST] */
  @type.float32
  maxSpeed = 0.05;

  /** m_update (bool) [READWRITE, PERSIST] */
  @type.boolean
  update = true;

  /** m_zoomCurve (ITriScalarFunctionPtr) [READWRITE, PERSIST] */
  @type.object.ref("ITriScalarFunction")
  zoomCurve = createDefaultZoomCurve();

  /** Blue exposes m_translationFromParent.z, not the native Vector3. */
  @type.float32
  translationFromParent = 20;

  /**
   * Application override for close-up inspection; null retains Carbon's
   * max(1, frontClip) floor (EveCamera.cpp:257-260). Zero removes that floor.
   * This optional policy is not a Carbon member.
   * @type {number|null}
   */
  minimumDistance = null;

  /** m_minPitch (float) [READWRITE, PERSIST] */
  @type.float32
  minPitch = -1.4;

  /** m_maxPitch (float) [READWRITE, PERSIST] */
  @type.float32
  maxPitch = 1.4;

  /** m_minYaw (float) [READWRITE, PERSIST] */
  @type.float32
  minYaw = 0;

  /** m_maxYaw (float) [READWRITE, PERSIST] */
  @type.float32
  maxYaw = 0;

  /** m_parentTranslationCurve (ITriVectorFunctionPtr) [READWRITE] */
  @type.object.ref("ITriVectorFunction")
  parent = null;

  /** m_idleScale (float) [READWRITE, PERSIST] */
  @type.float32
  idleScale = 2;

  /** m_alignment (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  alignment = vec3.fromValues(0, 1, 0);

  /** m_useExtraParentTranslation (bool) [READWRITE] */
  @type.boolean
  useExtraTranslation = false;

  /** m_projectionMatrix (TriProjectionPtr) [READWRITE] */
  @type.object.ref("TriProjection")
  projectionMatrix = new TriProjection();

  /** m_projectionTransform (Matrix) @carbon */
  _projectionTransform = mat4.create();

  /** m_viewMatrix (TriViewPtr) [READ] */
  @type.object.ref("TriView")
  viewMatrix = new TriView();

  /** m_idleMove (bool) [READWRITE, PERSIST] */
  @type.boolean
  idleMove = false;

  /**
   * Builds Carbon's aspect-clamped, off-centre projection matrix.
   *
   * @implemented
   * @carbon
   * @param {mat4} out Receives the projection matrix.
   * @param {number} aspectRatio The width-to-height ratio; 0 or a non-finite value becomes 1, and above 1.6 the frustum is clamped.
   * @param {number} fieldOfView The vertical field of view in radians; 0 or a non-finite value becomes 1.
   * @param {number} offsetX The horizontal centre offset, as a fraction of the half width.
   * @param {number} offsetY The vertical centre offset, as a fraction of the half height.
   * @param {number} front The near clip distance.
   * @param {number} back The far clip distance.
   * @param {TriProjection|null} [projection=null] When given, receives the matrix as its custom projection.
   * @returns {mat4} `out`.
   */
  static CalculateProjectionMatrix(
    out,
    aspectRatio,
    fieldOfView,
    offsetX,
    offsetY,
    front,
    back,
    projection = null
  )
  {
    if (!aspectRatio || !Number.isFinite(aspectRatio)) aspectRatio = 1;
    if (!fieldOfView || !Number.isFinite(fieldOfView)) fieldOfView = 1;

    let halfWidth = aspectRatio * front * Math.tan(fieldOfView * 0.5);
    let halfHeight = front * Math.tan(fieldOfView * 0.5);
    if (aspectRatio > 1.6)
    {
      const adjustment = aspectRatio / 1.6;
      halfWidth /= adjustment;
      halfHeight /= adjustment;
    }

    const left = -halfWidth + halfWidth * offsetX;
    const right = halfWidth + halfWidth * offsetX;
    const top = halfHeight + halfHeight * offsetY;
    const bottom = -halfHeight + halfHeight * offsetY;
    writePerspectiveOffCenter(out, left, right, bottom, top, front, back);
    if (projection) projection.CustomProjection(out);
    return out;
  }

  /**
   * Recovers the vertical field of view in radians from a projection matrix
   * produced by CalculateProjectionMatrix, undoing the aspect clamp that method
   * applies above 1.6.
   *
   * @implemented
   * @carbon
   * @param {mat4} transform The projection matrix.
   * @returns {number} The vertical field of view in radians.
   */
  static CalculateFovFromProjection(transform)
  {
    const aspectRatio = transform[0] ? transform[5] / transform[0] : 0;
    const aspectAdjustment = aspectRatio > 1.6 ? aspectRatio / 1.6 : 1;
    return 2 * Math.atan(aspectAdjustment / transform[5]);
  }

  /**
   * Rebuilds a projection matrix with new near and far clip distances,
   * preserving the field of view, aspect ratio and centre offsets recovered from
   * the original.
   *
   * @implemented
   * @carbon
   * @param {mat4} original The projection matrix to rebuild.
   * @param {number} nearClip The new near clip distance.
   * @param {number} farClip The new far clip distance.
   * @param {mat4} out Receives the rebuilt matrix.
   * @returns {mat4} `out`.
   */
  static ModifyClipPlanes(original, nearClip, farClip, out)
  {
    const aspectRatio = original[0] ? original[5] / original[0] : 0;
    const fieldOfView = EveCamera.CalculateFovFromProjection(original);
    return EveCamera.CalculateProjectionMatrix(
      out,
      aspectRatio,
      fieldOfView,
      original[8],
      original[9],
      nearClip,
      farClip
    );
  }

  /**
   * Rebuilds a projection matrix with extra normalized x and y centre offsets
   * added to those the original already carries, used to shift the view frustum
   * without moving the camera.
   *
   * @implemented
   * @carbon
   * @param {mat4} original The projection matrix to rebuild.
   * @param {number} xOffset The horizontal offset added to the original's.
   * @param {number} yOffset The vertical offset added to the original's.
   * @param {number} nearClip The near clip distance.
   * @param {number} farClip The far clip distance.
   * @param {mat4} out Receives the rebuilt matrix.
   * @returns {mat4} `out`.
   */
  static AddCenterOffset(original, xOffset, yOffset, nearClip, farClip, out)
  {
    const aspectRatio = original[0] ? original[5] / original[0] : 0;
    const fieldOfView = EveCamera.CalculateFovFromProjection(original);
    return EveCamera.CalculateProjectionMatrix(
      out,
      aspectRatio,
      fieldOfView,
      original[8] + xOffset,
      original[9] + yOffset,
      nearClip,
      farClip
    );
  }

  /**
   * Returns the camera's TriView wrapper, whose transform is rewritten by each
   * successful update; it is live storage, not a copy.
   *
   * @implemented
   * @carbon
   * @returns {TriView} The camera's view wrapper.
   */
  GetViewMatrix()
  {
    return this.viewMatrix;
  }

  /**
   * Returns the camera's TriProjection wrapper, whose transform is rebuilt from
   * the field of view and clip planes on each update.
   *
   * @implemented
   * @carbon
   * @returns {TriProjection} The camera's projection wrapper.
   */
  GetProjection()
  {
    return this.projectionMatrix;
  }

  /**
   * Returns the world position resolved by the last update; the vector is the
   * camera's own storage and is overwritten next update.
   *
   * @implemented
   * @carbon
   * @returns {vec3} The camera's own position vector.
   */
  GetPosition()
  {
    return this.pos;
  }

  /**
   * Carbon method Dolly (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   * @param {number} factor The distance added to translationFromParent.
   */
  Dolly(factor)
  {
    this.translationFromParent += factor;
  }

  /**
   * Carbon method OrbitParent (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   * @param {number} horizontal The yaw input, scaled by maxSpeed.
   * @param {number} vertical The pitch input, scaled by maxSpeed.
   */
  OrbitParent(horizontal, vertical)
  {
    const oldYaw = this._yawSpeed;
    const oldPitch = this._pitchSpeed;
    this._yawSpeed += this.maxSpeed * horizontal;
    this._pitchSpeed -= this.maxSpeed * vertical;

    if (this._pitchSpeed > this.maxPitch && this._pitchSpeed - oldPitch < 0)
    {
      this._pitchSpeed = this.maxPitch;
    }
    else if (this._pitchSpeed < this.minPitch && oldPitch - this._pitchSpeed < 0)
    {
      this._pitchSpeed = this.minPitch;
    }

    if (this.minYaw !== this.maxYaw)
    {
      if (this._yawSpeed > this.maxYaw && this._yawSpeed - oldYaw < 0)
      {
        this._yawSpeed = this.maxYaw;
      }
      else if (this._yawSpeed < this.minYaw && oldYaw - this._yawSpeed < 0)
      {
        this._yawSpeed = this.minYaw;
      }
    }
  }

  /**
   * Carbon method RotateOnOrbit (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   * @param {number} horizontal The yaw input, scaled by maxSpeed.
   * @param {number} vertical The pitch input, scaled by maxSpeed.
   */
  RotateOnOrbit(horizontal, vertical)
  {
    const oldYaw = this._yawIntSpeed;
    const oldPitch = this._pitchIntSpeed;
    this._yawIntSpeed += this.maxSpeed * horizontal;
    this._pitchIntSpeed -= this.maxSpeed * vertical;

    if (this._pitchIntSpeed > this.maxPitch && this._pitchIntSpeed - oldPitch < 0)
    {
      this._pitchIntSpeed = this.maxPitch;
    }
    else if (this._pitchIntSpeed < this.minPitch && oldPitch - this._pitchIntSpeed < 0)
    {
      this._pitchIntSpeed = this.minPitch;
    }

    if (this.minYaw !== this.maxYaw)
    {
      if (this._yawIntSpeed > this.maxYaw && this._yawIntSpeed - oldYaw < 0)
      {
        this._yawIntSpeed = this.maxYaw;
      }
      else if (this._yawIntSpeed < this.minYaw && oldYaw - this._yawIntSpeed < 0)
      {
        this._yawIntSpeed = this.minYaw;
      }
    }

    fromYawPitchRollCarbon(this.rotationOfInterest, this._yawInt, this._pitchInt, 0);
  }

  /**
   * Carbon Zoom (EveCamera.cpp:190-214): steps, or jumps to, a zoom curve key
   * and starts the field-of-view animation towards it. The zoom curve is
   * BlueCastPtr'd to Tr2CurveScalar. A key at or past the last key wraps to 0;
   * Carbon then indexes the keys unchecked, so a negative key throws here
   * instead of reading undefined, after storing it as Carbon does.
   *
   * @implemented
   * @param {number} [key] The key to jump to; -1 steps to the next one.
   * @returns {void}
   * @throws {RangeError} When the selected key is negative.
   */
  Zoom(key = -1)
  {
    const curve = BeClasses.DynamicCast(this.zoomCurve, Tr2CurveScalar);
    const keys = curve ? curve.GetKeys() : null;
    if (!keys || keys.length < 1)
    {
      CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "%s", "Tried to zoom but the camera had no keys on zoomCurve");
      return;
    }

    if (key !== -1)
    {
      this._zoomKey = Math.trunc(key);
    }
    else
    {
      this._zoomKey++;
    }

    if (this._zoomKey >= keys.length - 1)
    {
      this._zoomKey = 0;
    }

    const selected = keys[this._zoomKey];
    if (selected === undefined)
    {
      throw new RangeError(`EveCamera.Zoom: zoom key ${this._zoomKey} out of range, key count is ${keys.length}.`);
    }
    this._zoomTime = selected.time;
  }

  /**
   * Updates the camera's native orbit state.
   *
   * Carbon reads real time and the device aspect ratio from globals. The
   * portable runtime accepts them explicitly while retaining simulation time
   * as argument zero for TriStepSetView compatibility.
   *
   * @adapted Receives Carbon's global device aspect ratio and real clock as optional
   *   arguments so the camera remains GPU- and platform-free. An application
   *   minimumDistance override permits character close-ups; null preserves the
   *   native distance floor.
   * @carbon
   * @param {number} time The simulation time, in Blue ticks, that samples the parent, the interest and the noise curves.
   * @param {number} [aspectRatio=1] The width-to-height ratio of the projection.
   * @param {number} [realTime=time] The real time, in Blue ticks, that the frame delta is measured on.
   * @returns {boolean} False when update is off or a value had to be repaired; otherwise true.
   */
  Update(time, aspectRatio = 1, realTime = time)
  {
    if (!this.update)
    {
      return false;
    }

    const simTime = time;
    const now = realTime;
    let failed = false;
    if (this._startTime === 0)
    {
      this._startTime = simTime;
    }

    // Carbon cpp:243-250: the frame delta is real-time ticks in float seconds; the parent samples its Be::Time overload.
    const deltaTime = Math.fround(CcpTime.timeAsDouble(now - this._time));
    this._time = now;

    const parentPosition = vec3.zero(CAMERA_PARENT_POSITION);
    if (this.parent) this.parent.GetValueAt__Ticks(simTime, parentPosition);
    if (this.useExtraTranslation)
    {
      vec3.add(parentPosition, parentPosition, this.extraTranslation);
    }

    const minimumDistance = this.minimumDistance ?? Math.max(1, this.frontClip);
    if (this.translationFromParent < minimumDistance)
    {
      this.translationFromParent = minimumDistance;
    }
    if (!Number.isFinite(this.translationFromParent))
    {
      this.translationFromParent = 1;
      failed = true;
    }

    // Carbon cpp:275-287: the zoom curve as a Tr2CurveScalar. Carbon checks
    // only the upper bound before indexing; a negative zoom key (stored by
    // Zoom before it threw) reads keys[key + 1] unchecked, which throws here.
    const zoomCurve = BeClasses.DynamicCast(this.zoomCurve, Tr2CurveScalar);
    if (zoomCurve && zoomCurve.Length() > 0)
    {
      const keys = zoomCurve.GetKeys();
      if (keys.length > this._zoomKey + 1)
      {
        const nextKey = keys[this._zoomKey + 1];
        if (nextKey === undefined)
        {
          throw new RangeError(`EveCamera.Update: zoom key ${this._zoomKey + 1} out of range, key count is ${keys.length}.`);
        }
        if (this._zoomTime < nextKey.time)
        {
          this._zoomTime = Math.min(this._zoomTime + deltaTime, nextKey.time);
          this.fieldOfView = zoomCurve.Update(this._zoomTime);
        }
      }
    }

    const frictionDelta = this.friction * deltaTime;
    this.yaw = (this.yaw + frictionDelta * this._yawSpeed) / (1 + frictionDelta);
    this.yaw = cutoffYawPitch(this.yaw, this._yawSpeed);
    this.pitch = (this.pitch + frictionDelta * this._pitchSpeed) / (1 + frictionDelta);
    this.pitch = cutoffYawPitch(this.pitch, this._pitchSpeed);
    this._CapPitchAndYaw();

    fromYawPitchRollCarbon(this.rotationAroundParent, this.yaw, this.pitch, 0);
    vec3.set(CAMERA_TRANSLATION, 0, 0, this.translationFromParent);
    vec3.applyQuaternion(CAMERA_POSITION, CAMERA_TRANSLATION, this.rotationAroundParent);
    vec3.add(CAMERA_POSITION, CAMERA_POSITION, parentPosition);

    this._idleTheta += deltaTime * this.idleSpeed;
    if (this._idleTheta > Math.PI * 2)
    {
      this._idleTheta %= Math.PI * 2;
    }

    let idleYaw = 0;
    let idlePitch = 0;
    if (this.idleMove)
    {
      idleYaw = this.idleScale * Math.cos(this._idleTheta);
      idlePitch = 1.2 * idleYaw * Math.sin(this._idleTheta);
    }

    if (this.noiseCurve)
    {
      // Carbon cpp:325-347: the noise curves take the ticks since start in seconds.
      this.noise = this.noiseCurve.Update(CcpTime.timeAsDouble(simTime - this._startTime)) > 0;
    }
    else
    {
      this.noise = false;
    }

    if (this.noise)
    {
      if (this.noiseScaleCurve)
      {
        const nextNoiseScale = this.noiseScaleCurve.Update(CcpTime.timeAsDouble(simTime - this._startTime));
        if (Number.isFinite(nextNoiseScale)) this.noiseScale = nextNoiseScale;
      }
      if (this.noiseDampCurve)
      {
        const nextNoiseDamp = this.noiseDampCurve.Update(CcpTime.timeAsDouble(simTime - this._startTime));
        if (Number.isFinite(nextNoiseDamp)) this.noiseDamp = nextNoiseDamp;
      }

      this._noiseX = (this._noiseX + this.noiseDamp * (carbonRandom.triRand() - 0.5)) /
        (1 + this.noiseDamp * deltaTime);
      this._noiseX = Math.max(-this._maxNoise, Math.min(this._maxNoise, this._noiseX));
      this._noiseY = (this._noiseY + this.noiseDamp * (carbonRandom.triRand() - 0.5)) /
        (1 + this.noiseDamp * deltaTime);
      this._noiseY = Math.max(-this._maxNoise, Math.min(this._maxNoise, this._noiseY));
      idleYaw += this.noiseScale * this._noiseX;
      idlePitch += this.noiseScale * this._noiseY;
    }

    vec3.copy(CAMERA_INTEREST, parentPosition);
    vec3.subtract(CAMERA_TO_INTEREST, CAMERA_INTEREST, CAMERA_POSITION);
    vec3.normalize(CAMERA_TO_INTEREST, CAMERA_TO_INTEREST);
    vec3.scale(CAMERA_EXTENDED_INTEREST, CAMERA_TO_INTEREST, 100);
    vec3.cross(CAMERA_SIDE, CAMERA_TO_INTEREST, EveCamera._WORLD_UP);
    vec3.cross(CAMERA_UP, CAMERA_SIDE, CAMERA_TO_INTEREST);
    vec3.scaleAndAdd(CAMERA_EXTENDED_INTEREST, CAMERA_EXTENDED_INTEREST, CAMERA_SIDE, idleYaw);
    vec3.scaleAndAdd(CAMERA_EXTENDED_INTEREST, CAMERA_EXTENDED_INTEREST, CAMERA_UP, idlePitch);
    vec3.add(CAMERA_INTEREST, CAMERA_POSITION, CAMERA_EXTENDED_INTEREST);

    this._yawInt = (this._yawInt + frictionDelta * this._yawIntSpeed) / (1 + frictionDelta);
    this._yawInt = cutoffYawPitch(this._yawInt, this._yawIntSpeed);
    this._pitchInt = (this._pitchInt + frictionDelta * this._pitchIntSpeed) / (1 + frictionDelta);
    this._pitchInt = cutoffYawPitch(this._pitchInt, this._pitchIntSpeed);

    if (this._trackInterest && this.interest)
    {
      this.interest.GetValueAt__Ticks(simTime, CAMERA_TRACK_POSITION);
      vec3.subtract(CAMERA_TRACK_POSITION, CAMERA_TRACK_POSITION, CAMERA_POSITION);
      vec3.set(
        CAMERA_TRACK_LOCAL,
        vec3.dot(CAMERA_TRACK_POSITION, CAMERA_SIDE),
        vec3.dot(CAMERA_TRACK_POSITION, CAMERA_UP),
        vec3.dot(CAMERA_TRACK_POSITION, CAMERA_TO_INTEREST)
      );
      const radius = vec3.length(CAMERA_TRACK_LOCAL);
      const interestPitch = radius > 0 ? Math.asin(CAMERA_TRACK_LOCAL[1] / radius) : 0;
      const interestYaw = Math.atan2(CAMERA_TRACK_LOCAL[0], CAMERA_TRACK_LOCAL[2]);
      this._yawIntSpeed = -interestYaw;
      this._pitchIntSpeed = interestPitch;
    }
    else if (
      this.rotationOfInterest[0] === 0 &&
      this.rotationOfInterest[1] === 0 &&
      this.rotationOfInterest[2] === 0 &&
      this.rotationOfInterest[3] === 1
    )
    {
      this._yawIntSpeed = 0;
      this._pitchIntSpeed = 0;
    }

    this._pitchInt = Math.max(this.minPitch, Math.min(this.maxPitch, this._pitchInt));
    if (this.minYaw !== this.maxYaw)
    {
      if (this._yawInt > this.maxYaw) this._yawInt = this.maxYaw;
      // Preserve Carbon's m_yaw test here (EveCamera.cpp:438).
      else if (this.yaw < this.minYaw) this._yawInt = this.minYaw;
    }
    fromYawPitchRollCarbon(this.rotationOfInterest, this._yawInt, this._pitchInt, 0);

    vec3.applyQuaternion(CAMERA_REAL_UP, this.alignment, this.rotationAroundParent);
    vec3.normalize(CAMERA_REAL_UP, CAMERA_REAL_UP);
    if (!isFiniteVector(CAMERA_REAL_UP) || vec3.squaredLength(CAMERA_REAL_UP) === 0)
    {
      vec3.set(CAMERA_REAL_UP, 0, 1, 0);
      failed = true;
    }

    vec3.subtract(CAMERA_LOOK_AT_LENGTH, CAMERA_POSITION, CAMERA_INTEREST);
    if (vec3.length(CAMERA_LOOK_AT_LENGTH) === 0)
    {
      vec3.add(CAMERA_POSITION, CAMERA_POSITION, CAMERA_TRANSLATION);
      failed = true;
    }
    if (!isFiniteVector(CAMERA_INTEREST) || !isFiniteVector(CAMERA_POSITION))
    {
      vec3.zero(CAMERA_INTEREST);
      vec3.copy(CAMERA_POSITION, CAMERA_TRANSLATION);
      failed = true;
    }

    mat4.lookAt(CAMERA_VIEW, CAMERA_POSITION, CAMERA_INTEREST, CAMERA_REAL_UP);
    quat.invert(CAMERA_INVERSE_ROTATION, this.rotationOfInterest);
    mat4.fromQuat(CAMERA_INTEREST_ROTATION, CAMERA_INVERSE_ROTATION);
    // Carbon (row-vector): view * interestRotation - view first.
    mat4.multiply(CAMERA_INTEREST_VIEW, CAMERA_INTEREST_ROTATION, CAMERA_VIEW);
    EveCamera.CalculateProjectionMatrix(
      this._projectionTransform,
      aspectRatio,
      this.fieldOfView,
      this.centerOffset,
      0,
      this.frontClip,
      this.backClip,
      this.projectionMatrix
    );

    vec3.copy(this.pos, CAMERA_POSITION);
    vec3.copy(this.intr, CAMERA_INTEREST);
    EveCamera._CopyViewBasis(CAMERA_INTEREST_VIEW, this.viewVec, this.upVec, this.rightVec);
    if (vec3.length(this.viewVec) && vec3.length(this.upVec) && vec3.length(this.rightVec))
    {
      this.viewMatrix.SetTransform(CAMERA_INTEREST_VIEW);
    }
    else
    {
      failed = true;
      EveCamera._CopyViewBasis(CAMERA_VIEW, this.viewVec, this.upVec, this.rightVec);
      this.viewMatrix.SetTransform(CAMERA_VIEW);
    }

    if (this.audio2Listener) this.audio2Listener.UpdatePlacement(this.viewVec, this.upVec, this.pos);
    if (failed && !this._failedLastFrame)
    {
      if (this.errorHandler) this.errorHandler.HandleEvent(null);
    }
    this._failedLastFrame = failed;
    return !failed;
  }

  /**
   * Carbon's Update, then the view rebuilt from the orbit itself, for a camera
   * far from the origin.
   *
   * Update aims the view with a look-at from the camera position to a point
   * 100 m ahead of it (EveCamera.cpp:376-386, 502), both float32. Far from the
   * origin float32 steps are tens of metres, so that 100 m direction wobbles:
   * about 0.15 degrees at 10^7 m and 2 degrees at 10^8 m, and it stops turning
   * at all past 10^9 m (registered as a quirk in the Carbon defects register).
   * This keeps everything Update computed (clip planes, projection, zoom, pitch
   * and yaw limits, interest rotation) and replaces only the view: its axes are
   * the orbit rotation's, as the look-at makes them in exact arithmetic, and
   * its translation is taken from the interest point and the distance in
   * float64 (view = T(0, 0, -distance) R^-1 T(-interest), as ccpwgl's orbit
   * camera builds it). Idle sway and noise, which Carbon adds to the look-at
   * point, are not applied.
   *
   * @param {number} time Simulation time in ticks, as Update takes it.
   * @param {number} [aspectRatio=1] Viewport aspect ratio.
   * @param {number} [realTime=time] Real time in ticks.
   * @returns {boolean} Update's result.
   */
  StableUpdate(time, aspectRatio = 1, realTime = time)
  {
    const result = this.Update(time, aspectRatio, realTime);
    // Update is off, or fell back after invalid input: keep its view.
    if (!result) return result;

    // The orbit's +Z, the camera's back axis: rotationAroundParent applied to (0, 0, 1) in float64.
    const [ qx, qy, qz, qw ] = this.rotationAroundParent;
    const z = [ 2 * (qx * qz + qw * qy), 2 * (qy * qz - qw * qx), 1 - 2 * (qx * qx + qy * qy) ];
    const zLength = Math.sqrt(z[0] * z[0] + z[1] * z[1] + z[2] * z[2]);
    if (!(zLength > 0)) return result;
    for (let axis = 0; axis < 3; axis++) z[axis] /= zLength;

    // Side and up from Carbon's real up, as the look-at derives them.
    const up = Array.from(CAMERA_REAL_UP);
    const x = [ up[1] * z[2] - up[2] * z[1], up[2] * z[0] - up[0] * z[2], up[0] * z[1] - up[1] * z[0] ];
    const xLength = Math.sqrt(x[0] * x[0] + x[1] * x[1] + x[2] * x[2]);
    if (!(xLength > 0)) return result;
    for (let axis = 0; axis < 3; axis++) x[axis] /= xLength;
    const y = [ z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0] ];

    // The eye is interest + distance * z, so -(axis . eye) is -(axis . interest), less the distance on z.
    const interest = Array.from(CAMERA_PARENT_POSITION), distance = this.translationFromParent;
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    mat4.set(CAMERA_VIEW,
      x[0], y[0], z[0], 0,
      x[1], y[1], z[1], 0,
      x[2], y[2], z[2], 0,
      -dot(x, interest), -dot(y, interest), -(dot(z, interest) + distance), 1);
    // Carbon (row-vector): view * interestRotation - view first, as Update does.
    mat4.multiply(CAMERA_INTEREST_VIEW, CAMERA_INTEREST_ROTATION, CAMERA_VIEW);
    EveCamera._CopyViewBasis(CAMERA_INTEREST_VIEW, this.viewVec, this.upVec, this.rightVec);
    this.viewMatrix.SetTransform(CAMERA_INTEREST_VIEW);
    for (let axis = 0; axis < 3; axis++) this.pos[axis] = interest[axis] + z[axis] * distance;
    vec3.copy(this.intr, interest);
    return result;
  }

  /**
   * Re-derives yaw and pitch when the parent-orbit rotation quaternion changes,
   * and re-evaluates interest tracking (clearing the interest orbit speeds) when
   * the interest object changes.
   *
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   * @param {string} propertyName The changed member's name; "rotationAroundParent" and "interest" are handled.
   * @returns {boolean} Always true.
   */
  _OnNotifyMember(propertyName)
  {
    if (IsMatch(propertyName, "rotationAroundParent"))
    {
      quaternionToYawPitchRoll(CAMERA_YAW_PITCH_ROLL, this.rotationAroundParent);
      this.yaw = CAMERA_YAW_PITCH_ROLL[0];
      this.pitch = CAMERA_YAW_PITCH_ROLL[1];
    }

    if (IsMatch(propertyName, "interest"))
    {
      this._trackInterest = !!this.interest && this.interest !== this.parent;
      if (!this._trackInterest)
      {
        this._yawIntSpeed = 0;
        this._pitchIntSpeed = 0;
      }
    }
    return true;
  }

  /**
   * Carbon method ResetStartTime (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   */
  ResetStartTime()
  {
    this._startTime = 0;
  }

  /**
   * Carbon method SetOrbit (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   * @param {number} yaw The yaw in radians.
   * @param {number} pitch The pitch in radians.
   */
  SetOrbit(yaw, pitch)
  {
    this.yaw = yaw;
    this.pitch = pitch;
    this._yawSpeed = this.yaw;
    this._pitchSpeed = this.pitch;
    this._yawSpeed %= Math.PI * 2;
    this.yaw %= Math.PI * 2;
  }

  /**
   * Carbon method SetRotationOnOrbit (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   * @param {number} yaw The interest-orbit yaw in radians.
   * @param {number} pitch The interest-orbit pitch in radians.
   */
  SetRotationOnOrbit(yaw, pitch)
  {
    this._yawInt = yaw;
    this._pitchInt = pitch;
    this._yawIntSpeed = yaw;
    this._pitchIntSpeed = pitch;
    fromYawPitchRollCarbon(this.rotationOfInterest, this._yawInt, this._pitchInt, 0);
  }

  /**
   * Clamps pitch into the authored min/max range, and yaw as well but only when
   * a yaw range is configured, that is when minYaw and maxYaw differ.
   *
   * @carbon
   */
  _CapPitchAndYaw()
  {
    this.pitch = Math.max(this.minPitch, Math.min(this.maxPitch, this.pitch));
    if (this.minYaw !== this.maxYaw)
    {
      this.yaw = Math.max(this.minYaw, Math.min(this.maxYaw, this.yaw));
    }
  }

  /**
   * Extracts the view, up and right basis vectors out of a view transform into
   * the supplied vectors.
   *
   * @param {mat4} transform The view transform.
   * @param {vec3} view Receives the view vector.
   * @param {vec3} up Receives the up vector.
   * @param {vec3} right Receives the right vector.
   */
  static _CopyViewBasis(transform, view, up, right)
  {
    vec3.set(view, transform[2], transform[6], transform[10]);
    vec3.set(up, transform[1], transform[5], transform[9]);
    vec3.set(right, transform[0], transform[4], transform[8]);
  }

  static _WORLD_UP = [0, 1, 0];

}

// Exact native Blue exposure: only these identities participate in loading.
