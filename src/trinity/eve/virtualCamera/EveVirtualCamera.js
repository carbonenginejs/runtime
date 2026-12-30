
import { exposure as be } from "#be";
import { ITr2DebugRenderable } from "../../../blue/interfaces/ITr2DebugRenderable.js";
// Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCamera.h
// Source: trinity/trinity/Eve/VirtualCamera/EveVirtualCamera.cpp
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { meta, type } from "#schema";
import { BlueList } from "#blue";
import { EveVirtualCameraBehaviourFloatBase } from "./behaviour/EveVirtualCameraBehaviourFloatBase.js";
import { EveVirtualCameraBehaviourVector3Base } from "./behaviour/EveVirtualCameraBehaviourVector3Base.js";
import { IEveSpaceObject2 } from "../IEveSpaceObject2.js";
import { ITr2DebugRenderer2 } from "../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../../blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../../blue/interfaces/Tr2DebugObjectReference.js";
import { TriDebugFont } from "../../core/TriDebugTextRenderer.js";
import { color } from "#math/color";


const SCRUB_INCREMENT_DT = 1 / 60;
const SCRUB_MAX_ITERATIONS = 20;

// The debug gizmo's axes, size and colours (EveVirtualCamera.cpp:16-26). The border keeps the gizmo out of view when
// looking through the camera, whatever the near clip.
const RIGHT = vec3.fromValues(1, 0, 0);
const FORWARD = vec3.fromValues(0, 0, 1);
const DEBUG_SCALAR = 0.01;
const DEBUG_COLOR_SUCCESS = 0xffaa9911;
const DEBUG_COLOR_FAIL = 0xffff0000;
const DEBUG_COLOR = Tr2DebugColor.create__Uint32ZFail(DEBUG_COLOR_SUCCESS, DEBUG_COLOR_FAIL);
const DEBUG_BORDER_SIZE = 0.1;

/**
 * Cinematic camera defined by a position, a point of interest, a field of view
 * and a roll, each rebuilt every update from its own list of behaviours over a
 * local timeline.
 */
@be.define({
  name: "EveVirtualCamera",
  // EveVirtualCamera.h:16-17: the C++ base list, in Carbon's order.
  inherit: [ ITr2DebugRenderable ],
  // EveVirtualCamera_Blue.cpp:10-66, in Carbon's order.
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "animationTimelineLength", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "running", be.READ ],
    [ be.ATTR, "fov", be.READ ],
    [ be.ATTR, "roll", be.READ ],
    [ be.ATTR, "position", be.READ ],
    [ be.ATTR, "pointOfInterest", be.READ ],
    [ be.ATTR, "localElapsedTime", be.READ ],
    [ be.ATTR, "positionAnchorCenter", be.READ ],
    [ be.ATTR, "positionAnchorRadius", be.READ ],
    [ be.ATTR, "positionAnchorForwardDirection", be.READ ],
    // CE-246 bug: Carbon maps these two onto m_positionAnchorCenter / m_positionAnchorRadius, not
    // m_pointOfInterestAnchorCenter / m_pointOfInterestAnchorRadius (EveVirtualCamera_Blue.cpp:25-26). Reproduced.
    [ be.ATTR, "pointOfInterestAnchorCenter", be.READ, "positionAnchorCenter" ],
    [ be.ATTR, "pointOfInterestAnchorRadius", be.READ, "positionAnchorRadius" ],
    [ be.ATTR, "pointOfInterestAnchorForwardDirection", be.READ ],
    [ be.PROP_RO, "forward" ],
    [ be.PROP_RO, "right" ],
    [ be.PROP_RO, "up" ],
    [ be.METHOD, "GetViewMatrix", be.WRAP ],
    [ be.METHOD, "GetProjectionMatrix", be.WRAP ],
    [ be.METHOD, "UpdateExternal", be.WRAP ],
    [ be.METHOD, "Play", be.WRAP ],
    [ be.METHOD, "Pause", be.WRAP ],
    [ be.METHOD, "Stop", be.WRAP ],
    [ be.METHOD, "UpdateToLocalTime", be.WRAP ],
    [ be.ATTR, "positionBehaviours", be.READ | be.PERSIST ],
    [ be.ATTR, "pointOfInterestBehaviours", be.READ | be.PERSIST ],
    [ be.ATTR, "fovBehaviours", be.READ | be.PERSIST ],
    [ be.ATTR, "rollBehaviours", be.READ | be.PERSIST ],
    [ be.ATTR, "positionAnchors", be.READ ],
    [ be.ATTR, "pointOfInterestAnchors", be.READ ]
  ]
})
export class EveVirtualCamera extends ITr2DebugRenderable
{
  /** m_position (Vector3) [READ] */
  @type.vec3
  position = vec3.create();

  /**
   * m_pointOfInterestAnchorCenter (Vector3), private (EveVirtualCamera.h:97): no row maps it.
   * @carbon
   */
  _pointOfInterestAnchorCenter = vec3.create();

  /** m_positionAnchorCenter (Vector3) [READ] (EveVirtualCamera.h:93) */
  @type.vec3
  positionAnchorCenter = vec3.create();

  /** m_pointOfInterestAnchors (PIEveSpaceObject2Vector) [READ] */
  @type.list("IEveSpaceObject2")
  pointOfInterestAnchors = new BlueList();

  /** m_positionAnchors (PIEveSpaceObject2Vector) [READ] */
  @type.list("IEveSpaceObject2")
  positionAnchors = new BlueList();

  /** m_localElapsedTime (float) [READ] */
  @type.float32
  localElapsedTime = 0;

  /** m_pointOfInterest (Vector3) [READ] */
  @type.vec3
  pointOfInterest = vec3.create();

  /**
   * m_pointOfInterestAnchorRadius (float), private (EveVirtualCamera.h:98): no row maps it.
   * @carbon
   */
  _pointOfInterestAnchorRadius = 0;

  /** m_positionAnchorRadius (float) [READ] (EveVirtualCamera.h:94) */
  @type.float32
  positionAnchorRadius = 0;

  /** m_positionAnchorForwardDirection (Vector3) [READ] */
  @type.vec3
  positionAnchorForwardDirection = vec3.create();

  /** m_pointOfInterestAnchorForwardDirection (Vector3) [READ] */
  @type.vec3
  pointOfInterestAnchorForwardDirection = vec3.create();

  /** m_fovBehaviours (PEveVirtualCameraBehaviourFloatBaseVector) [READ, PERSIST] */
  @type.list("EveVirtualCameraBehaviourFloatBase")
  fovBehaviours = new BlueList();

  /** m_pointOfInterestBehaviours (PEveVirtualCameraBehaviourVector3BaseVector) [READ, PERSIST] */
  @type.list("EveVirtualCameraBehaviourVector3Base")
  pointOfInterestBehaviours = new BlueList();

  /** m_positionBehaviours (PEveVirtualCameraBehaviourVector3BaseVector) [READ, PERSIST] */
  @type.list("EveVirtualCameraBehaviourVector3Base")
  positionBehaviours = new BlueList();

  /** m_rollBehaviours (PEveVirtualCameraBehaviourFloatBaseVector) [READ, PERSIST] */
  @type.list("EveVirtualCameraBehaviourFloatBase")
  rollBehaviours = new BlueList();

  /** m_roll (float) [READ] */
  @type.float32
  roll = 0;

  /** m_fov (float) [READ] */
  @type.float32
  fov = 1;

  /** m_animationTimelineLength (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    widget: "float",
    min: 0,
    max: 99999
  })
  animationTimelineLength = 10;

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "Virtual Camera";

  /** m_isRunning (bool) [READ]: true while the camera is active and its timeline advances. */
  @type.boolean
  running = false;

  /**
   * Carbon MAP_PROPERTY_READONLY "forward" over GetViewDirection
   * (EveVirtualCamera_Blue.cpp:29): the unit direction towards the point of
   * interest.
   *
   * @implemented
   * @returns {vec3} A new vector holding the view direction.
   */
  @type.vec3
  get forward()
  {
    return this.GetViewDirection(vec3.create());
  }

  /**
   * Carbon MAP_PROPERTY_READONLY "right" over GetRightDirection
   * (EveVirtualCamera_Blue.cpp:30): the unit right direction.
   *
   * @implemented
   * @returns {vec3} A new vector holding the right direction.
   */
  @type.vec3
  get right()
  {
    return this.GetRightDirection(vec3.create());
  }

  /**
   * Carbon MAP_PROPERTY_READONLY "up" over GetUpDirection
   * (EveVirtualCamera_Blue.cpp:31): the roll-adjusted unit up direction.
   *
   * @implemented
   * @returns {vec3} A new vector holding the up direction.
   */
  @type.vec3
  get up()
  {
    return this.GetUpDirection(vec3.create());
  }

  /**
   * Carbon EveVirtualCamera::GetViewMatrix (EveVirtualCamera.cpp:134-137): LookAtMatrix from the current position,
   * point of interest and roll-adjusted up direction.
   *
   * @adapted Carbon returns Matrix by value; JavaScript fills a caller-supplied mat4, and the up direction is a new vec3.
   * @param {mat4} out Receives the view matrix.
   * @returns {mat4} `out`.
   */
  GetViewMatrix(out)
  {
    return mat4.lookAtCarbon(out, this.position, this.pointOfInterest, this.GetUpDirection(vec3.create()));
  }

  /**
   * Carbon EveVirtualCamera::GetProjectionMatrix (EveVirtualCamera.cpp:139-142): PerspectiveFovMatrix from the camera's
   * field of view and the supplied framing values.
   *
   * @adapted Carbon returns Matrix by value; JavaScript fills a caller-supplied mat4.
   * @param {number} aspectRatio
   * @param {number} frontClip Near plane distance
   * @param {number} backClip Far plane distance
   * @param {mat4} out
   * @returns {mat4}
   */
  GetProjectionMatrix(aspectRatio, frontClip, backClip, out)
  {
    return mat4.perspectiveFovCarbon(out, this.fov, aspectRatio, frontClip, backClip);
  }

  /**
   * Returns the normalized direction from the camera position towards its point
   * of interest.
   *
   * @adapted Carbon returns Vector3 by value; JavaScript fills a caller-supplied vec3.
   * @carbon
   * @param {vec3} out Receives the direction.
   * @returns {vec3} `out`.
   */
  GetViewDirection(out)
  {
    return vec3.normalize(out, vec3.subtract(out, this.pointOfInterest, this.position));
  }

  /**
   * Returns the view direction, as a virtual camera always faces its point of
   * interest.
   *
   * @adapted Carbon returns Vector3 by value; JavaScript fills a caller-supplied vec3.
   * @carbon
   * @param {vec3} out Receives the direction.
   * @returns {vec3} `out`.
   */
  GetForwardDirection(out)
  {
    return this.GetViewDirection(out);
  }

  /**
   * Returns the up vector obtained by orthogonalizing world up against the view
   * direction and then rotating it about the view axis by the roll angle, which
   * is authored in degrees.
   *
   * @adapted Carbon returns Vector3 by value; JavaScript fills a caller-supplied vec3.
   * @carbon
   * @param {vec3} out Receives the up direction.
   * @returns {vec3} `out`.
   */
  GetUpDirection(out)
  {
    const view = this.GetForwardDirection(vec3.create());
    const right = vec3.normalize(vec3.create(), vec3.cross(vec3.create(), view, vec3.fromValues(0, 1, 0)));
    vec3.normalize(out, vec3.cross(out, right, view));
    const rotation = quat.setAxisAngle(quat.create(), view, -this.roll * Math.PI / 180);
    return vec3.normalize(out, vec3.applyQuaternion(out, out, rotation));
  }

  /**
   * Returns the normalized cross product of the forward and up directions.
   *
   * @adapted Carbon returns Vector3 by value; JavaScript fills a caller-supplied vec3.
   * @carbon
   * @param {vec3} out Receives the right direction.
   * @returns {vec3} `out`.
   */
  GetRightDirection(out)
  {
    return vec3.normalize(out, vec3.cross(out, this.GetForwardDirection(vec3.create()), this.GetUpDirection(vec3.create())));
  }

  /**
   * Advances the local timeline (only while running), refreshes the anchor
   * centre, radius and forward state, and re-evaluates position, point of
   * interest, field of view and roll from their behaviour lists; each value is
   * written back only when its behaviour list is non-empty, so an unauthored
   * channel keeps whatever was set externally.
   *
   * @adapted Carbon's value-returning anchor and behaviour calls run through static helpers that fill caller-supplied
   *   vectors, and each vector behaviour's result is a new vec3. The anchors' forward direction is always (0, 0, 1):
   *   Carbon's GetForwardDirectionOfAnchors, which averages each anchor's rotated forward axis, zeroes y and
   *   normalizes, is not ported.
   * @carbon
   * @param {number} deltaTime The frame delta in seconds; ignored while the camera is not running.
   */
  Update(deltaTime)
  {
    const dt = this.running ? deltaTime : 0;
    this.localElapsedTime += dt;
    // EveVirtualCamera.cpp:183-189: each anchor list's centre, forward direction and bounding radius.
    this.positionAnchorRadius = EveVirtualCamera._updateAnchorState(this.positionAnchors, this.positionAnchorCenter, this.positionAnchorForwardDirection);
    this._pointOfInterestAnchorRadius = EveVirtualCamera._updateAnchorState(this.pointOfInterestAnchors, this._pointOfInterestAnchorCenter, this.pointOfInterestAnchorForwardDirection);
    const position = vec3.clone(this.positionAnchorCenter);
    const pointOfInterest = vec3.clone(this._pointOfInterestAnchorCenter);
    let fov = 1;
    let roll = 0;
    EveVirtualCamera._applyVectorBehaviours(this.positionBehaviours, this, position, dt, this.localElapsedTime, this.positionAnchorCenter, this.positionAnchorRadius, this.positionAnchorForwardDirection);
    EveVirtualCamera._applyVectorBehaviours(this.pointOfInterestBehaviours, this, pointOfInterest, dt, this.localElapsedTime, this._pointOfInterestAnchorCenter, this._pointOfInterestAnchorRadius, this.pointOfInterestAnchorForwardDirection);
    fov = EveVirtualCamera._applyFloatBehaviours(this.fovBehaviours, this, fov, dt, this.localElapsedTime, this.positionAnchorCenter, this.positionAnchorRadius, this.positionAnchorForwardDirection);
    roll = EveVirtualCamera._applyFloatBehaviours(this.rollBehaviours, this, roll, dt, this.localElapsedTime, this.positionAnchorCenter, this.positionAnchorRadius, this.positionAnchorForwardDirection);
    if (this.positionBehaviours.length)
    {
      vec3.copy(this.position, position);
    }
    if (this.pointOfInterestBehaviours.length)
    {
      vec3.copy(this.pointOfInterest, pointOfInterest);
    }
    if (this.fovBehaviours.length)
    {
      this.fov = fov;
    }
    if (this.rollBehaviours.length)
    {
      this.roll = roll;
    }
  }

  /**
   * Starts the local timeline advancing on subsequent updates.
   *
   * @implemented
   */
  @meta.ui({
    icon: "far-play",
    placement: "BOTH"
  })
  Play()
  {
    this.running = true;
  }

  /**
   * Freezes the local timeline without resetting it, so updates leave the
   * evaluated transform where it is.
   *
   * @implemented
   */
  @meta.ui({
    icon: "far-pause",
    placement: "BOTH"
  })
  Pause()
  {
    this.running = false;
  }

  /**
   * Rewinds the local timeline to zero and stops it advancing.
   *
   * @implemented
   */
  @meta.ui({
    icon: "far-stop",
    placement: "BOTH"
  })
  Stop()
  {
    this.Reset();
    this.running = false;
  }

  /**
   * Rewinds the local timeline to zero, leaving the running state alone.
   *
   * @implemented
   * @carbon
   */
  Reset()
  {
    this.localElapsedTime = 0;
  }

  /**
   * Scrubs the camera to an absolute local time by replaying Update in fixed 1/60s steps so that stateful behaviours see a plausible history; the step count is capped at 20 and the step size grows to cover longer jumps. The camera is forced running for the scrub and its previous running state is restored afterwards.
   *
   * @implemented
   * @param {number} time Target local elapsed time in seconds; may be negative
   */
  UpdateToLocalTime(time)
  {
    const diff = time - this.localElapsedTime;
    let dt = SCRUB_INCREMENT_DT;
    let iterations = Math.floor(Math.abs(diff / dt));
    if (iterations > SCRUB_MAX_ITERATIONS)
    {
      iterations = SCRUB_MAX_ITERATIONS;
      dt = diff / SCRUB_MAX_ITERATIONS;
    }
    iterations -= 1;
    const wasRunning = this.running;
    this.Play();
    for (let i = 0; i < iterations; i++)
    {
      this.Update(dt);
    }
    this.Update(time - this.localElapsedTime);
    if (!wasRunning)
    {
      this.Pause();
    }
  }

  /**
   * Copies field of view, roll, position and point of interest from another
   * camera, leaving behaviours, name and timeline untouched.
   *
   * @implemented
   * @carbon
   * @param {EveVirtualCamera} source The camera to copy from.
   */
  CopyTransform(source)
  {
    this.fov = source.fov;
    this.roll = source.roll;
    vec3.copy(this.position, source.position);
    vec3.copy(this.pointOfInterest, source.pointOfInterest);
  }

  /**
   * Writes a transform supplied from outside directly onto the camera, used to
   * drive it from a host application or a transition instead of from behaviours.
   *
   * @implemented
   * @param {vec3} position The camera position to copy.
   * @param {vec3} pointOfInterest The look-at point to copy.
   * @param {number} fov The vertical field of view in radians.
   * @param {number} roll The roll in degrees.
   */
  UpdateExternal(position, pointOfInterest, fov, roll)
  {
    vec3.copy(this.position, position);
    vec3.copy(this.pointOfInterest, pointOfInterest);
    this.fov = fov;
    this.roll = roll;
  }

  /**
   * Returns the camera name used to look it up in the camera system.
   *
   * @implemented
   * @carbon
   * @returns {string} The camera name.
   */
  GetName()
  {
    return this.name;
  }

  /**
   * Sets the camera name, coercing the argument to a string.
   *
   * @implemented
   * @carbon
   * @param {*} name The new name, converted to a string.
   */
  SetName(name)
  {
    this.name = String(name);
  }

  /**
   * Returns the timeline length in seconds that behaviours divide local elapsed
   * time by to get their normalized curve time.
   *
   * @implemented
   * @carbon
   * @returns {number} The timeline length in seconds.
   */
  GetAnimationTimelineLength()
  {
    return this.animationTimelineLength;
  }

  /**
   * Sets the timeline length in seconds; a length of zero makes behaviours treat
   * their normalized time as zero.
   *
   * @implemented
   * @carbon
   * @param {number} value The timeline length in seconds.
   */
  SetAnimationTimelineLength(value)
  {
    this.animationTimelineLength = value;
  }

  /**
   * Returns the vertical field of view in radians.
   *
   * @implemented
   * @carbon
   * @returns {number} The field of view in radians.
   */
  GetFov()
  {
    return this.fov;
  }

  /**
   * Sets the vertical field of view in radians; field-of-view behaviours
   * overwrite it on the next update.
   *
   * @implemented
   * @carbon
   * @param {number} value The field of view in radians.
   */
  SetFov(value)
  {
    this.fov = value;
  }

  /**
   * Returns the roll about the view axis in degrees.
   *
   * @implemented
   * @carbon
   * @returns {number} The roll in degrees.
   */
  GetRoll()
  {
    return this.roll;
  }

  /**
   * Sets the roll about the view axis in degrees; roll behaviours overwrite it
   * on the next update.
   *
   * @implemented
   * @carbon
   * @param {number} value The roll in degrees.
   */
  SetRoll(value)
  {
    this.roll = value;
  }

  /**
   * Copies the world-space camera position into out.
   *
   * @adapted Carbon returns Vector3 by value; JavaScript fills a caller-supplied vec3.
   * @carbon
   * @param {vec3} out Receives the position.
   * @returns {vec3} `out`.
   */
  GetPosition(out)
  {
    return vec3.copy(out, this.position);
  }

  /**
   * Copies a world-space position into the camera, preserving the identity of
   * the backing vector.
   *
   * @implemented
   * @carbon
   * @param {vec3} value The position to copy.
   */
  SetPosition(value)
  {
    vec3.copy(this.position, value);
  }

  /**
   * Copies the world-space point the camera looks at into out.
   *
   * @adapted Carbon returns Vector3 by value; JavaScript fills a caller-supplied vec3.
   * @carbon
   * @param {vec3} out Receives the point of interest.
   * @returns {vec3} `out`.
   */
  GetPointOfInterest(out)
  {
    return vec3.copy(out, this.pointOfInterest);
  }

  /**
   * Copies a world-space look-at point into the camera, preserving the identity
   * of the backing vector.
   *
   * @implemented
   * @carbon
   * @param {vec3} value The point of interest to copy.
   */
  SetPointOfInterest(value)
  {
    vec3.copy(this.pointOfInterest, value);
  }

  /**
   * Appends a vector3 behaviour whose returned offset is accumulated into the
   * camera position, starting from the position anchor centre.
   *
   * @implemented
   * @carbon
   * @param {EveVirtualCameraBehaviourVector3Base} behaviour The behaviour to append.
   */
  AddPositionBehaviour(behaviour)
  {
    this.positionBehaviours.push(behaviour);
  }

  /**
   * Appends a vector3 behaviour whose returned offset is accumulated into the
   * point of interest, starting from the point-of-interest anchor centre.
   *
   * @implemented
   * @carbon
   * @param {EveVirtualCameraBehaviourVector3Base} behaviour The behaviour to append.
   */
  AddPointOfInterestBehaviour(behaviour)
  {
    this.pointOfInterestBehaviours.push(behaviour);
  }

  /**
   * Appends a float behaviour whose returned delta is accumulated into the field
   * of view, which restarts from 1 radian each update.
   *
   * @implemented
   * @carbon
   * @param {EveVirtualCameraBehaviourFloatBase} behaviour The behaviour to append.
   */
  AddFOVBehaviour(behaviour)
  {
    this.fovBehaviours.push(behaviour);
  }

  /**
   * Appends a float behaviour whose returned delta is accumulated into the roll,
   * which restarts from 0 degrees each update.
   *
   * @implemented
   * @carbon
   * @param {EveVirtualCameraBehaviourFloatBase} behaviour The behaviour to append.
   */
  AddRollBehaviour(behaviour)
  {
    this.rollBehaviours.push(behaviour);
  }

  /**
   * Adds each active behaviour's returned offset into value in list order, so
   * later behaviours see the running result of the earlier ones together with
   * the anchor centre, radius and forward direction.
   *
   * @param {Array<EveVirtualCameraBehaviourVector3Base>} behaviours The behaviours to run.
   * @param {EveVirtualCamera} camera The camera handed to each behaviour.
   * @param {vec3} value The running value, updated in place.
   * @param {number} deltaTime The frame delta in seconds.
   * @param {number} localTime The camera's local elapsed time in seconds.
   * @param {vec3} anchorCenter The anchor centre.
   * @param {number} anchorRadius The anchor radius.
   * @param {vec3} anchorForward The anchor forward direction.
   */
  static _applyVectorBehaviours(behaviours, camera, value, deltaTime, localTime, anchorCenter, anchorRadius, anchorForward)
  {
    for (let i = 0; i < behaviours.length; i++)
    {
      const behaviour = behaviours[i];
      if (behaviour.IsActive())
      {
        vec3.add(value, value, behaviour.Update(camera, value, deltaTime, localTime, anchorCenter, anchorRadius, anchorForward, vec3.create()));
      }
    }
  }

  /**
   * Returns value with each active behaviour's returned delta added in list
   * order; a non-numeric result counts as zero.
   *
   * @param {Array<EveVirtualCameraBehaviourFloatBase>} behaviours The behaviours to run.
   * @param {EveVirtualCamera} camera The camera handed to each behaviour.
   * @param {number} value The starting value.
   * @param {number} deltaTime The frame delta in seconds.
   * @param {number} localTime The camera's local elapsed time in seconds.
   * @param {vec3} anchorCenter The anchor centre.
   * @param {number} anchorRadius The anchor radius.
   * @param {vec3} anchorForward The anchor forward direction.
   * @returns {number} The value with every active behaviour's delta added.
   */
  static _applyFloatBehaviours(behaviours, camera, value, deltaTime, localTime, anchorCenter, anchorRadius, anchorForward)
  {
    for (let i = 0; i < behaviours.length; i++)
    {
      const behaviour = behaviours[i];
      if (behaviour.IsActive())
      {
        value += behaviour.Update(camera, value, deltaTime, localTime, anchorCenter, anchorRadius, anchorForward);
      }
    }
    return value;
  }

  /**
   * Recomputes the averaged centre, forward direction and enclosing radius of one anchor list, which behaviours use to scale and orient themselves relative to the anchored objects.
   * @param {Array} anchors The anchor list.
   * @param {Float32Array} center Receives the anchors' mean model centre.
   * @param {Float32Array} forward Receives the forward direction.
   * @returns {number} The bounding radius; with no anchors the forward direction becomes +Z and the radius 1000.
   */
  static _updateAnchorState(anchors, center, forward)
  {
    vec3.zero(center);
    if (!anchors.length)
    {
      vec3.set(forward, 0, 0, 1);
      return 1000;
    }
    // GetCenterOfAnchors: the mean model centre, summed in double precision.
    // vec3_0: one anchor's model centre; vec4_0: its bounding sphere.
    const { vec3_0, vec4_0 } = EveVirtualCamera.scratch;
    let x = 0, y = 0, z = 0;
    for (let i = 0; i < anchors.length; i++)
    {
      const anchor = anchors[i];
      anchor.GetModelCenterWorldPosition(vec3_0);
      x += vec3_0[0];
      y += vec3_0[1];
      z += vec3_0[2];
    }
    vec3.set(center, x / anchors.length, y / anchors.length, z / anchors.length);
    EveVirtualCamera.getForwardDirectionOfAnchors(anchors, forward);
    return EveVirtualCamera.getAnchorsBoundingSphereRadius(anchors, center);
  }

  /**
   * Carbon GetForwardDirectionOfAnchors (EveVirtualCamera.cpp:81-102), a free function there: the mean of the anchors'
   * forward directions, each its world rotation applied to +Z and normalized, summed in double precision, then flattened
   * onto the XZ plane and normalized. With no anchors it is +Z.
   *
   * @implemented
   * @param {Array<IEveSpaceObject2>} anchors The anchors.
   * @param {vec3} out Receives the direction.
   * @returns {vec3} `out`.
   * @carbon
   */
  static getForwardDirectionOfAnchors(anchors, out)
  {
    if (anchors.length === 0)
    {
      return vec3.set(out, 0, 0, 1);
    }

    const { mat4_0, quat_0, vec3_0 } = EveVirtualCamera.scratch;
    let x = 0, z = 0;
    for (let i = 0; i < anchors.length; i++)
    {
      const anchor = anchors[i];
      anchor.GetLocalToWorldTransform(mat4.identity(mat4_0));
      quat.fromRotationMatrixCarbon(quat_0, mat4_0);
      vec3.applyQuaternion(vec3_0, FORWARD, quat_0);
      vec3.normalizeCarbon(vec3_0, vec3_0);
      x += vec3_0[0];
      z += vec3_0[2];
    }
    return vec3.normalizeCarbon(out, vec3.set(out, x / anchors.length, 0, z / anchors.length));
  }

  /**
   * Carbon GetAnchorsBoundingSphereRadius (EveVirtualCamera.cpp:48-79), a free function there: the radius around
   * `center` that holds every anchor's bounding sphere. Only anchors with a sphere count; with none, or no anchors, it
   * is 1000, so behaviours relative to the radius work in kilometres.
   *
   * @implemented
   * @param {Array<IEveSpaceObject2>} anchors The anchors.
   * @param {vec3} center The centre the radius is measured from.
   * @returns {number} The radius.
   * @carbon
   */
  static getAnchorsBoundingSphereRadius(anchors, center)
  {
    const { vec3_0, vec4_0 } = EveVirtualCamera.scratch;
    let radius = 0;
    for (let i = 0; i < anchors.length; i++)
    {
      const anchor = anchors[i];
      if (anchor.GetBoundingSphere(vec4_0))
      {
        anchor.GetModelCenterWorldPosition(vec3_0);
        radius = Math.max(radius, vec3.distance(vec3_0, center) + vec4_0[3]);
      }
    }
    return radius === 0 ? 1000 : radius;
  }

  static scratch = { vec3_0: vec3.create(), vec4_0: vec4.create(), mat4_0: mat4.create(), quat_0: quat.create() };

  /** RenderDebugInfo's working values, apart from those getAnchorsBoundingSphereRadius uses. */
  static debugScratch = {
    mat4_0: mat4.create(),
    mat4_1: mat4.create(),
    mat4_2: mat4.create(),
    mat4_3: mat4.create(),
    quat_0: quat.create(),
    vec3_0: vec3.create(),
    vec3_1: vec3.create(),
    vec3_2: vec3.create(),
    color_0: color.create()
  };

  /**
   * Carbon: EveVirtualCamera::GetDebugOptions (trinity/trinity/Eve/VirtualCamera/EveVirtualCamera.cpp:402-405).
   *
   * @implemented
   * @param {Tr2DebugRendererOptions} options Debug options to fill.
   * @carbon
   */
  GetDebugOptions(options)
  {
    options.add("Virtual Cameras");
  }

  /**
   * Carbon RenderDebugInfo (EveVirtualCamera.cpp:407-433): with the "Virtual Cameras" option, refreshes both anchor
   * radii, then draws a camera gizmo sized by the position anchors' radius (two film reels, a lens cone and a body box,
   * placed in the inverse view), the camera's name behind it, and a labelled sphere at the point of interest.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer Debug renderer to draw into.
   * @carbon
   */
  RenderDebugInfo(renderer)
  {
    if (renderer.HasOption(this, "Virtual Cameras"))
    {
      this.positionAnchorRadius = EveVirtualCamera.getAnchorsBoundingSphereRadius(this.positionAnchors, this.positionAnchorCenter);
      this._pointOfInterestAnchorRadius = EveVirtualCamera.getAnchorsBoundingSphereRadius(this.pointOfInterestAnchors, this._pointOfInterestAnchorCenter);

      const coneSize = Math.max(this.positionAnchorRadius * DEBUG_SCALAR, 1);
      const poiSize = Math.max(this._pointOfInterestAnchorRadius * DEBUG_SCALAR, 1);

      const { mat4_0, mat4_1, mat4_2, mat4_3, quat_0, vec3_0, vec3_1, vec3_2, color_0 } = EveVirtualCamera.debugScratch;
      // Carbon Inverse( GetViewMatrix() ) (cpp:417).
      const invView = mat4.inverseCarbon(mat4_0, this.GetViewMatrix(mat4_0));
      // Carbon TransformationMatrix( 1, rotation, translation ) * invView.
      const coneTransform = mat4.multiply(mat4_1, invView, mat4.fromRotationTranslation(mat4_1, quat.setAxisAngle(quat_0, RIGHT, Math.PI / 2), vec3.set(vec3_0, 0, 0, coneSize / 2 + DEBUG_BORDER_SIZE)));
      quat.setAxisAngle(quat_0, FORWARD, Math.PI / 2);
      const filmReel1Transform = mat4.multiply(mat4_2, invView, mat4.fromRotationTranslation(mat4_2, quat_0, vec3.set(vec3_0, 0, coneSize * 2, coneSize * 2)));
      const filmReel2Transform = mat4.multiply(mat4_3, invView, mat4.fromRotationTranslation(mat4_3, quat_0, vec3.set(vec3_0, 0, coneSize * 1.675, coneSize * 3.55)));

      const owner = Tr2DebugObjectReference.create__Object(this);
      const { Lit } = ITr2DebugRenderer2.Effect;
      const textColor = color.fromARGB(color_0, DEBUG_COLOR_SUCCESS);

      // The camera.
      renderer.DrawCylinder__TransformHeight(owner, filmReel1Transform, coneSize, coneSize / 4, 12, Lit, DEBUG_COLOR);
      renderer.DrawCylinder__TransformHeight(owner, filmReel2Transform, coneSize / 1.5, coneSize / 4, 12, Lit, DEBUG_COLOR);
      renderer.DrawCone__TransformRadius(owner, coneTransform, -coneSize, coneSize, 12, Lit, DEBUG_COLOR);
      renderer.DrawBox__Transform(owner, invView, vec3.set(vec3_0, coneSize / 1.5, coneSize, coneSize + DEBUG_BORDER_SIZE), vec3.set(vec3_1, -coneSize / 1.5, -coneSize, coneSize * 4), Lit, DEBUG_COLOR);
      renderer.DrawText(TriDebugFont.TRI_DBG_FONT_LARGE, vec3.scaleAndAdd(vec3_2, this.position, this.GetForwardDirection(vec3_2), coneSize * -2), textColor, this.name);

      // The point of interest.
      renderer.DrawText(TriDebugFont.TRI_DBG_FONT_LARGE, this.pointOfInterest, textColor, `${this.name} POI`);
      renderer.DrawSphere__CenterRadius(owner, this.pointOfInterest, poiSize, 16, Lit, DEBUG_COLOR);
    }
  }
}
