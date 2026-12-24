import { exposure as be } from "#be";
import { random as carbonRandom } from "#math/random";
// Source: trinity/trinity/Tr2CurveLineSet.h
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { ITr2Pickable } from "../ITr2Pickable.js";
import { INotify, IsMatch } from "#blue";
import { color } from "#math/color";
import { Tr2CpuUsage, Tr2GpuUsage } from "#consts/render-context";
import { Failed } from "../../../trinityal/ALResult.js";
import { Tr2BufferAL } from "../../../trinityal/Tr2BufferAL/Tr2BufferAL.js";
import { Tr2BufferDescriptionAL } from "../../../trinityal/Tr2BufferAL/Tr2BufferDescriptionAL.js";
import { Tr2VertexDefinition } from "../vertex/Tr2VertexDefinition/Tr2VertexDefinition.js";
import { Tr2EffectStateManager } from "../../shader/Tr2EffectStateManager.js";
import { Tr2Renderer } from "../Tr2Renderer.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../context/Tr2RenderContext.js";
import { Tr2RenderBatch } from "../batch/TriRenderBatch/index.js";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { Tr2CurveLineSetLineData } from "./Tr2CurveLineSetLineData.js";
import { TriBatchType } from "#consts/graphics";
import { Tr2PickType, TR2_PICK_TYPE_DEFAULT } from "#consts/graphics/tr2PickType";
import { ITr2Renderable } from "../ITr2Renderable.js";
import { Tr2DeviceResource } from "../device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "../device/deviceResourceState.js";
import { TelemetryZone } from "../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../global/statistics/trinityTelemetryCategory.js";


const LINE_STRIDE = 80;

/** LineVertex in floats, for the float and uint views of the staging bytes. */
const LINE_FLOATS = LINE_STRIDE / 4;
const FLOAT_MAX = 3.4028234663852886e38;

/** Native SwizzleColor (Tr2CurveLineSet.cpp:160); ARGB word to RGBA bytes. */
function swizzleColor(value)
{
  const word = color.toARGB(value);
  return ((word & 0xff0000) >>> 16) | (word & 0xff00ff00) | ((word & 0xff) << 16);
}

/** Extends the native axis-aligned bound with one point. */
function includeBox(min, max, point)
{
  vec3.min(min, min, point);
  vec3.max(max, max, point);
}


function includePoint(sphere, point)
{
  const dx = point[0] - sphere[0];
  const dy = point[1] - sphere[1];
  const dz = point[2] - sphere[2];
  const distanceSquared = dx * dx + dy * dy + dz * dz;
  if (distanceSquared <= sphere[3] * sphere[3] + 1e-4)
  {
    return;
  }
  const distance = Math.sqrt(distanceSquared);
  const factor = 0.5 * (1 - sphere[3] / distance);
  sphere[0] += factor * dx;
  sphere[1] += factor * dy;
  sphere[2] += factor * dz;
  sphere[3] = 0.5 * (sphere[3] + distance);
}


function hermite(out, start, tangentStart, end, tangentEnd, time)
{
  const t2 = time * time;
  const t3 = t2 * time;
  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + time;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;
  out[0] = h00 * start[0] + h10 * tangentStart[0] + h01 * end[0] + h11 * tangentEnd[0];
  out[1] = h00 * start[1] + h10 * tangentStart[1] + h01 * end[1] + h11 * tangentEnd[1];
  out[2] = h00 * start[2] + h10 * tangentStart[2] + h01 * end[2] + h11 * tangentEnd[2];
  return out;
}


/**
 * Carbon: RotationMatrix (Matrix_inline.h:388-413)
 *
 * The rotation by angle about axis, in Carbon's row-vector layout, which shares gl-matrix's bytes. Normalize answers
 * zero for a zero axis (Vector3_inline.h:181-192), so a zero axis gives diag( cos( angle ) ), where gl-matrix's
 * fromRotation answers null.
 *
 * @param {mat4} out Receives the matrix.
 * @param {vec3} axis The rotation axis; need not be unit length.
 * @param {number} angle The angle in radians.
 * @returns {mat4} out
 */
function rotationMatrix(out, axis, angle)
{
  const length = Math.sqrt(axis[0] * axis[0] + axis[1] * axis[1] + axis[2] * axis[2]);
  const scale = length !== 0 ? 1 / length : 0;
  const x = axis[0] * scale, y = axis[1] * scale, z = axis[2] * scale;
  const sinAngle = Math.sin(angle), cosAngle = Math.cos(angle), t = 1 - cosAngle;
  out[0] = t * x * x + cosAngle;
  out[1] = t * y * x + sinAngle * z;
  out[2] = t * z * x - sinAngle * y;
  out[3] = 0;
  out[4] = t * x * y - sinAngle * z;
  out[5] = t * y * y + cosAngle;
  out[6] = t * z * y + sinAngle * x;
  out[7] = 0;
  out[8] = t * x * z + sinAngle * y;
  out[9] = t * y * z - sinAngle * x;
  out[10] = t * z * z + cosAngle;
  out[11] = 0;
  out[12] = 0;
  out[13] = 0;
  out[14] = 0;
  out[15] = 1;
  return out;
}


function sphericalToCartesian(value, center)
{
  const phi = value[0];
  const theta = value[1];
  const radius = value[2];
  return vec3.fromValues(
    radius * Math.sin(phi) * Math.sin(theta) + center[0],
    radius * Math.cos(theta) + center[1],
    radius * Math.cos(phi) * Math.sin(theta) + center[2]
  );
}

/** A line set that draws curved and sphere-projected lines by tessellating them into straight segments. */
@be.define({
  name: "Tr2CurveLineSet",
  // Tr2CurveLineSet.h:19-22: the C++ base list, in Carbon's order.
  inherit: [ ITr2Renderable, Tr2DeviceResource, ITr2Pickable, INotify ],
  // Tr2CurveLineSet_Blue.cpp:10-181, in Carbon's order.
  interfaces: [ ITr2Renderable, INotify, ITr2Pickable ],
  members: [
    [ be.ATTR, "lineEffect", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "pickEffect", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "lineWidthFactor", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "additive", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "translation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "scaling", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "display", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "depthOffset", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "AddStraightLine", be.WRAP ],
    [ be.METHOD, "AddCurvedLineCrt", be.WRAP_OPTIONAL_ARGS, 1 ],
    [ be.METHOD, "AddCurvedLineSph", be.WRAP ],
    [ be.METHOD, "AddSpheredLineCrt", be.WRAP ],
    [ be.METHOD, "AddSpheredLineSph", be.WRAP ],
    [ be.METHOD, "ChangeLineColor", be.WRAP ],
    [ be.METHOD, "ChangeLineWidth", be.WRAP ],
    [ be.METHOD, "ChangeLinePositionCrt", be.WRAP ],
    [ be.METHOD, "ChangeLinePositionSph", be.WRAP ],
    [ be.METHOD, "ChangeLineIntermediateCrt", be.WRAP ],
    [ be.METHOD, "ChangeLineIntermediateSph", be.WRAP ],
    [ be.METHOD, "ChangeLineMultiColor", be.WRAP ],
    [ be.METHOD, "ChangeLineAnimation", be.WRAP ],
    [ be.METHOD, "ChangeLineSegmentation", be.WRAP ],
    [ be.METHOD, "RemoveLine", be.WRAP ],
    [ be.METHOD, "ClearLines", be.WRAP ],
    [ be.METHOD, "SubmitChanges", be.WRAP ]
  ]
})
export class Tr2CurveLineSet extends ITr2Renderable
{

  /**
   * m_lines: LineData records (h:205) tessellated into the owned AL vertex buffer.
   *
   * @carbon
   */
  @type.object.embed.array("Tr2CurveLineSet::LineData")
  lines = [];

  /**
   * Reusable invalid line slots, matching Carbon's stable ID behavior.
   *
   * @carbon
   */
  @type.uint32.array()
  emptyLineID = [];

  /**
   * Number of straight segments represented by the last submission.
   *
   * @carbon
   */
  @type.uint32
  currentSubmittedLineCount = 0;

  /**
   * Logical local-to-world transform used by renderable consumers.
   *
   * @carbon
   */
  @type.mat4
  worldTransform = mat4.create();

  /**
   * Carbon's incrementally grown local-space line bound.
   *
   * @carbon
   */
  @type.vec4
  boundingSphere = vec4.create();

  /**
   * Whether the last submission changed the local bounds.
   *
   * @carbon
   */
  @type.boolean
  boundsDirty = false;

  /**
   * Selects WRITE_OFTEN rather than WRITE when allocating the vertex stream.
   *
   * @carbon
   */
  @type.boolean
  dynamic = false;

  /**
   * Native device storage and grow-only segment capacity.
   *
   * @carbon
   */
  _vertexBuffer = new Tr2BufferAL();

  /** @carbon */
  _vertexBufferSize = 0;

  /** @carbon */
  _vertexDeclHandle = Tr2EffectStateManager.Unknown;

  /** @carbon */
  minBounds = vec3.create();

  /** @carbon */
  maxBounds = vec3.create();

  /** Reused byte staging replaces Carbon's untyped pool allocation. */
  _vertexBytes = null;

  /** The floats of _vertexBytes, a view made with the bytes. */
  _vertexFloats = null;

  /** The 32-bit words of _vertexBytes (the colour words), a view made with the bytes. */
  _vertexUints = null;

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; Tr2CurveLineSet.h:19-22).
  // Secondary-base methods are declared explicitly. Ours: Carbon's Tr2DeviceResource has no data
  // members (Tr2DeviceResource.h:27-63).

  /** Tr2DeviceResource: when set, the idle sweep skips this resource; only shared Trinity infrastructure sets it. */
  _neverPurge = false;

  /** Tr2DeviceResource: `NONE` or `PREPARED` (`Tr2DeviceResourceState`). */
  _state = Tr2DeviceResourceState.NONE;

  /** Tr2DeviceResource: the whole second of Blue frame time of the last use; an integer, so reads never box. */
  _stamp = 0;

  /** Tr2DeviceResource: moves on whenever this resource's registration stops being valid, so the old entry is dropped. */
  _generation = 0;

  /** Tr2DeviceResource: the generation of its entry in the registry, so it is registered once per generation. */
  _registeredGeneration = -1;

  /** Tr2DeviceResource: accumulated active-frame time (Blue ticks) before which a failed prepare is not tried again. */
  _retryAt = 0;

  /**
   * Carbon's constructor: prepares the empty set.
   *
   * Carbon prepares here (its constructor); here nothing prepares during a build: the
   * first use (IsGood) does, so a build that fails or is never drawn holds no
   * device objects.
   *
   * @adapted Carbon registers with the device here, as the Tr2DeviceResource
   *   base constructor does (Tr2DeviceResource.cpp:10-13). Here it registers on
   *   use (IsGood at its use site), so one built and never drawn is never listed
   *   and the device sweep releases a set left unused.
   */
  constructor()
  {
    super();
  }

  /**
   * Explicit final-owner cleanup replaces the native destructor.
   *
   * Carbon: ~Tr2CurveLineSet (trinity/trinity/Tr2CurveLineSet.cpp:37-40).
   * @adapted Retains existing JS teardown; the graph dispatches each base hook.
   * @returns {void}
   */
  _Destructor()
  {
    this.ReleaseResources();
  }

  /**
   * Explicit AL release replaces assigning the native empty buffer value.
   *
   * @adapted JavaScript has no destructors: the buffer is destroyed explicitly where Carbon assigns an empty one;
   *   Carbon's unused TriStorage parameter is not declared
   * @carbon
   */
  ReleaseResources()
  {
    this._vertexDeclHandle = Tr2EffectStateManager.Unknown;
    this._vertexBuffer.Destroy();
  }

  /**
   * Registers Carbon's 80-byte LineVertex declaration, then fills the stream.
   *
   * @returns {boolean} False when the declaration cannot be registered, otherwise the fill's result.
   * @implemented
   * @carbon
   */
  _OnPrepareResources()
  {
    if (this._vertexDeclHandle === Tr2EffectStateManager.Unknown)
    {
      const declaration = Tr2CurveLineSet._declaration;
      if (declaration.empty())
      {
        declaration.Add("FLOAT32_3", "POSITION");
        declaration.Add("FLOAT32_4", "TEXCOORD", 0);
        declaration.Add("FLOAT32_4", "TEXCOORD", 1);
        declaration.Add("FLOAT32_3", "TEXCOORD", 2);
        declaration.Add("FLOAT32_3", "TEXCOORD", 3);
        for (let index = 0; index < 3; index++) declaration.Add("UBYTE_4_NORM", "COLOR", index);
      }
      this._vertexDeclHandle = Tr2EffectStateManager.getVertexDeclarationHandle(declaration);
      if (this._vertexDeclHandle === Tr2EffectStateManager.Unknown) return false;
    }
    return this.FillVertexBuffer();
  }

  /**
   * Only the mapped width factor requires a vertex refill (cpp:50-58).
   *
   * @adapted refills now, as Carbon does, rather than on first use: the fill
   *   re-tessellates every line at the new width, resets
   *   currentSubmittedLineCount and rebuilds boundingSphere, which the next draw
   *   counts and culls by. IsGood then lists and stamps the set as in use, since a width
   *   edit is made to lines being shown; one edited and never drawn is still
   *   released by the sweep.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   * @param {*} name The changed member; only `lineWidthFactor` refills the vertices.
   * @returns {boolean} Always true.
   */
  _OnNotifyMember(name)
  {
    if (IsMatch(name, "lineWidthFactor"))
    {
      this.FillVertexBuffer();
      this.IsGood();
    }
    return true;
  }

  /**
   * Counts all live segments while retaining stable line identifiers.
   *
   * @returns {number} The segment count across every live line.
   * @implemented
   * @carbon
   */
  GetNumOfLines()
  {
    let count = 0;
    for (let i = 0; i < this.lines.length; i++)
    {
      const line = this.lines[i];
      if (line.type !== Tr2CurveLineSet.LineType.LINETYPE_INVALID) count += line.numOfSegments;
    }
    return count;
  }

  /** m_additive (bool) [READWRITE, PERSIST] */
  @type.boolean
  additive = false;

  /** m_translation (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  translation = vec3.create();

  /** m_rotation (Quaternion) [READWRITE, PERSIST] */
  @type.quat
  rotation = quat.create();

  /** m_scaling (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  scaling = vec3.fromValues(1, 1, 1);

  /** m_display (bool) [READWRITE, PERSIST] */
  @type.boolean
  display = true;

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /** m_lineWidthFactor (float) [READWRITE, NOTIFY, PERSIST] */


  @type.float32
  lineWidthFactor = 1;

  /** m_depthOffset (float) [READWRITE, PERSIST] */
  @type.float32
  depthOffset = 0;

  /** m_lineEffect (Tr2MaterialPtr) [READWRITE, NOTIFY, PERSIST] */


  @type.object.ref("Tr2Material")
  lineEffect = null;

  /** m_pickEffect (Tr2MaterialPtr) [READWRITE, NOTIFY, PERSIST] */


  @type.object.ref("Tr2Material")
  pickEffect = null;

  /**
   * Carbon method AddCurvedLineCrt (MAP_METHOD_AND_WRAP_OPTIONAL_ARGS).
   *
   * @param {vec3} position1 The start position in cartesian space.
   * @param {vec4} color1 The colour at the start position.
   * @param {vec3} position2 The end position in cartesian space.
   * @param {vec4} color2 The colour at the end position.
   * @param {vec3} middle The centre control point.
   * @param {number} width The line width in pixels.
   * @param {number} [segments=20] The number of subdivisions; below 1 uses 1.
   * @returns {number} The new line's ID.
   * @implemented
   */
  AddCurvedLineCrt(position1, color1, position2, color2, middle, width, segments = 20)
  {
    return this._addLineData(this._createLine(
      Tr2CurveLineSet.LineType.LINETYPE_CURVED,
      position1,
      color1,
      position2,
      color2,
      middle,
      width,
      segments > 0 ? Math.trunc(segments) : 1
    ));
  }

  /**
   * Carbon method AddCurvedLineSph (MAP_METHOD_AND_WRAP).
   *
   * @param {vec3} position1 The start position in spherical coordinates (phi, theta, radius).
   * @param {vec4} color1 The colour at the start position.
   * @param {vec3} position2 The end position in spherical coordinates (phi, theta, radius).
   * @param {vec4} color2 The colour at the end position.
   * @param {vec3} center The centre of the sphere the spherical coordinates are based on.
   * @param {vec3} middle The centre control point, in spherical coordinates.
   * @param {number} width The line width in pixels.
   * @returns {number} The new line's ID.
   * @implemented
   */
  AddCurvedLineSph(position1, color1, position2, color2, center, middle, width)
  {
    return this.AddCurvedLineCrt(
      sphericalToCartesian(position1, center),
      color1,
      sphericalToCartesian(position2, center),
      color2,
      sphericalToCartesian(middle, center),
      width
    );
  }

  /**
   * Carbon method AddSpheredLineCrt (MAP_METHOD_AND_WRAP).
   *
   * @param {vec3} position1 The start position on the sphere's surface, in cartesian space.
   * @param {vec4} color1 The colour at the start position.
   * @param {vec3} position2 The end position on the sphere's surface, in cartesian space.
   * @param {vec4} color2 The colour at the end position.
   * @param {vec3} center The centre of the sphere.
   * @param {number} width The line width in pixels.
   * @returns {number} The new line's ID.
   * @implemented
   */
  AddSpheredLineCrt(position1, color1, position2, color2, center, width)
  {
    return this._addLineData(this._createLine(
      Tr2CurveLineSet.LineType.LINETYPE_SPHERED,
      position1,
      color1,
      position2,
      color2,
      center,
      width,
      20
    ));
  }

  /**
   * Carbon method AddSpheredLineSph (MAP_METHOD_AND_WRAP).
   *
   * @param {vec3} position1 The start position on the sphere's surface, in spherical coordinates (phi, theta, radius).
   * @param {vec4} color1 The colour at the start position.
   * @param {vec3} position2 The end position on the sphere's surface, in spherical coordinates (phi, theta, radius).
   * @param {vec4} color2 The colour at the end position.
   * @param {vec3} center The centre of the sphere.
   * @param {number} width The line width in pixels.
   * @returns {number} The new line's ID.
   * @implemented
   */
  AddSpheredLineSph(position1, color1, position2, color2, center, width)
  {
    return this.AddSpheredLineCrt(
      sphericalToCartesian(position1, center),
      color1,
      sphericalToCartesian(position2, center),
      color2,
      center,
      width
    );
  }

  /**
   * Carbon method AddStraightLine (MAP_METHOD_AND_WRAP).
   *
   * @param {vec3} position1 The start position.
   * @param {vec4} color1 The colour at the start position.
   * @param {vec3} position2 The end position.
   * @param {vec4} color2 The colour at the end position.
   * @param {number} width The line width in pixels.
   * @returns {number} The new line's ID.
   * @implemented
   */
  AddStraightLine(position1, color1, position2, color2, width)
  {
    return this._addLineData(this._createLine(
      Tr2CurveLineSet.LineType.LINETYPE_STRAIGHT,
      position1,
      color1,
      position2,
      color2,
      vec3.create(),
      width,
      1
    ));
  }

  /**
   * Carbon method ChangeLineIntermediateSph (MAP_METHOD_AND_WRAP).
   *
   * @param {number} id The line ID an Add method returned; an invalid ID is ignored.
   * @param {vec3} intermediatePosition The new intermediate position, in spherical coordinates (phi, theta, radius).
   * @param {vec3} center The centre of the sphere the spherical coordinates are based on.
   * @implemented
   */
  ChangeLineIntermediateSph(id, intermediatePosition, center)
  {
    this.ChangeLineIntermediateCrt(id, sphericalToCartesian(intermediatePosition, center));
  }

  /**
   * Carbon method ChangeLineIntermediateCrt (MAP_METHOD_AND_WRAP).
   *
   * @param {number} id The line ID an Add method returned; an invalid ID is ignored.
   * @param {vec3} intermediatePosition The new intermediate position, in cartesian space.
   * @implemented
   */
  ChangeLineIntermediateCrt(id, intermediatePosition)
  {
    if (this._isValidLineID(id))
    {
      vec3.copy(this.lines[id].intermediatePosition, intermediatePosition);
    }
  }

  /**
   * Carbon method ChangeLinePositionSph (MAP_METHOD_AND_WRAP).
   *
   * @param {number} id The line ID an Add method returned; an invalid ID is ignored.
   * @param {vec3} position1 The new start position, in spherical coordinates (phi, theta, radius).
   * @param {vec3} position2 The new end position, in spherical coordinates (phi, theta, radius).
   * @param {vec3} center The centre of the sphere the spherical coordinates are based on.
   * @implemented
   */
  ChangeLinePositionSph(id, position1, position2, center)
  {
    this.ChangeLinePositionCrt(id, sphericalToCartesian(position1, center), sphericalToCartesian(position2, center));
  }

  /**
   * Carbon method ChangeLinePositionCrt (MAP_METHOD_AND_WRAP).
   *
   * @param {number} id The line ID an Add method returned; an invalid ID is ignored.
   * @param {vec3} position1 The new start position, in cartesian space.
   * @param {vec3} position2 The new end position, in cartesian space.
   * @implemented
   */
  ChangeLinePositionCrt(id, position1, position2)
  {
    if (this._isValidLineID(id))
    {
      vec3.copy(this.lines[id].position1, position1);
      vec3.copy(this.lines[id].position2, position2);
    }
  }

  /**
   * Carbon method ChangeLineAnimation (MAP_METHOD_AND_WRAP).
   *
   * @param {number} id The line ID an Add method returned; an invalid ID is ignored.
   * @param {vec4} color The overlay colour.
   * @param {number} speed How fast the pattern crawls along the line.
   * @param {number} scale The scale of the pattern across the line.
   * @implemented
   */
  ChangeLineAnimation(id, color, speed, scale)
  {
    if (this._isValidLineID(id))
    {
      vec4.copy(this.lines[id].overlayColor, color);
      this.lines[id].animationSpeed = speed;
      this.lines[id].animationScale = scale;
    }
  }

  /**
   * Carbon method ChangeLineMultiColor (MAP_METHOD_AND_WRAP).
   *
   * @param {number} id The line ID an Add method returned; an invalid ID is ignored.
   * @param {vec4} color The colour along the line up to the border.
   * @param {number} border The border position along the line, from 0 to 1.
   * @implemented
   */
  ChangeLineMultiColor(id, color, border)
  {
    if (this._isValidLineID(id))
    {
      vec4.copy(this.lines[id].multiColor, color);
      this.lines[id].multiColorBorder = border;
    }
  }

  /**
   * Carbon method ChangeLineSegmentation (MAP_METHOD_AND_WRAP).
   *
   * @param {number} id The line ID an Add method returned; an invalid ID or a straight line is ignored.
   * @param {number} numOfSegments The number of segments, truncated and at least 0.
   * @adapted
   */
  ChangeLineSegmentation(id, numOfSegments)
  {
    if (this._isValidLineID(id) && this.lines[id].type !== Tr2CurveLineSet.LineType.LINETYPE_STRAIGHT)
    {
      this.lines[id].numOfSegments = Math.max(0, Math.trunc(numOfSegments));
    }
  }

  /**
   * Carbon method ChangeLineColor (MAP_METHOD_AND_WRAP).
   *
   * @param {number} id The line ID an Add method returned; an invalid ID is ignored.
   * @param {vec4} color1 The new colour at the start position.
   * @param {vec4} color2 The new colour at the end position.
   * @implemented
   */
  ChangeLineColor(id, color1, color2)
  {
    if (this._isValidLineID(id))
    {
      vec4.copy(this.lines[id].color1, color1);
      vec4.copy(this.lines[id].color2, color2);
    }
  }

  /**
   * Carbon method ChangeLineWidth (MAP_METHOD_AND_WRAP).
   *
   * @param {number} id The line ID an Add method returned; an invalid ID is ignored.
   * @param {number} width The new line width.
   * @implemented
   */
  ChangeLineWidth(id, width)
  {
    if (this._isValidLineID(id))
    {
      this.lines[id].width = width;
    }
  }

  /**
   * Carbon method ClearLines (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   */
  ClearLines()
  {
    this.lines.length = 0;
    this.emptyLineID.length = 0;
  }

  /**
   * Carbon method RemoveLine (MAP_METHOD_AND_WRAP).
   *
   * Marks the line invalid and keeps its ID for reuse by the next Add.
   *
   * @param {number} id The line ID an Add method returned; an invalid ID is ignored.
   * @implemented
   */
  RemoveLine(id)
  {
    if (this._isValidLineID(id))
    {
      this.lines[id].type = Tr2CurveLineSet.LineType.LINETYPE_INVALID;
      this.emptyLineID.push(id);
    }
  }

  /**
   * Native submission intentionally reports success even when filling fails.
   *
   * @adapted fills now, as Carbon does, rather than on first use: the fill
   *   tessellates the submitted lines into the vertex buffer (growing it to fit),
   *   records currentSubmittedLineCount and rebuilds boundingSphere from the line
   *   points, which the next draw counts and culls by. IsGood then lists and stamps the
   *   set as in use, since submitted lines are about to be drawn; one submitted
   *   and never drawn is still released by the sweep.
   * @returns {boolean} Always true.
   */
  SubmitChanges()
  {
    this.FillVertexBuffer();
    this.IsGood();
    return true;
  }

  /**
   * Tessellates and maps the native six-vertex segments (cpp:357-600).
   * JS uses number intermediates and typed-array stores, not SIMD float math.
   * The existing TriPoolAllocator only leases named RawData structs; reusable
   * bytes on this owner replace its native untyped allocation, and only the
   * current lines' bytes are copied into the mapped buffer, as Carbon's memcpy
   * of byteSize (cpp:595-597).
   *
   * @returns {boolean} False when the vertex buffer cannot be created or mapped; true with no lines.
   * @adapted JavaScript has no untyped pool memory or SIMD floats: vertices are staged in reusable bytes held by this
   *   set, sized to the vertex buffer's capacity, and Carbon's failed pool allocation arm (empty the vertex buffer,
   *   answer false) is absent. Intermediates are doubles, and the buffer's Create takes a description object
   * @carbon
   */
  FillVertexBuffer()
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2CurveLineSet::FillVertexBuffer");
    try
    {
      this.currentSubmittedLineCount = 0;
      vec4.set(this.boundingSphere, 0, 0, 0, 0);
      this.minBounds.fill(FLOAT_MAX);
      this.maxBounds.fill(-FLOAT_MAX);
      this.boundsDirty = true;
      if (!this.lines.length) return true;

      const context = Tr2RenderContext_GetMainThreadRenderContext();
      const count = this.GetNumOfLines();
      const byteSize = count * 6 * LINE_STRIDE;
      if (!this._vertexBuffer.IsValid() || count > this._vertexBufferSize)
      {
        const result = this._vertexBuffer.Create(Tr2BufferDescriptionAL.create__Stride(
          LINE_STRIDE, count * 6, Tr2GpuUsage.VERTEX_BUFFER,
          this.dynamic ? Tr2CpuUsage.WRITE_OFTEN : Tr2CpuUsage.WRITE
        ), null, context);
        if (Failed(result)) return false;
        this._vertexBufferSize = count;
      }
      const capacity = this._vertexBufferSize * 6 * LINE_STRIDE;
      if (!this._vertexBytes || this._vertexBytes.length !== capacity)
      {
        this._vertexBytes = new Uint8Array(capacity); // alloc: retained staging capacity, resized only with the owned buffer
        this._vertexFloats = new Float32Array(this._vertexBytes.buffer); // alloc: a view of the buffer, made with it
        this._vertexUints = new Uint32Array(this._vertexBytes.buffer); // alloc: a view of the buffer, made with it
      }
      const floats = this._vertexFloats, uints = this._vertexUints;
      const scratch = Tr2CurveLineSet.scratch;
      const vec3_0 = scratch.vec3_0, vec3_1 = scratch.vec3_1, vec3_2 = scratch.vec3_2, vec3_3 = scratch.vec3_3;
      const vec3_4 = scratch.vec3_4, vec3_5 = scratch.vec3_5, vec3_6 = scratch.vec3_6;
      const vec4_0 = scratch.vec4_0, vec4_1 = scratch.vec4_1, mat4_0 = scratch.mat4_0;
      const segmentPoints = Tr2CurveLineSet._segmentPoints;
      const absolutePoints = Tr2CurveLineSet._absolutePoints;
      const types = Tr2CurveLineSet.LineType;
      for (let id = 0; id < this.lines.length; id++)
      {
        const line = this.lines[id], segments = line.numOfSegments;
        let at = this.currentSubmittedLineCount * 6 * LINE_FLOATS;
        if (line.type === types.LINETYPE_STRAIGHT)
        {
          vec3.scale(vec3_3, line.position1, 2);
          vec3.subtract(vec3_3, vec3_3, line.position2);
          vec3.scale(vec3_6, line.position2, 2);
          vec3.subtract(vec3_6, vec3_6, line.position1);
          this.WriteLineVerticesToBuffer(line.position1, line.color1, 0, line.position2,
            line.color2, 1, vec3_3, vec3_6, id, floats, uints, at);
          includePoint(this.boundingSphere, line.position1);
          includePoint(this.boundingSphere, line.position2);
          includeBox(this.minBounds, this.maxBounds, line.position1);
          includeBox(this.minBounds, this.maxBounds, line.position2);
          this.currentSubmittedLineCount++;
        }
        else if (line.type === types.LINETYPE_CURVED || line.type === types.LINETYPE_SPHERED)
        {
          const curved = line.type === types.LINETYPE_CURVED;
          if (curved)
          {
            vec3.subtract(vec3_1, line.intermediatePosition, line.position1);
            vec3.subtract(vec3_2, line.position2, line.intermediatePosition);
            hermite(vec3_3, line.position1, vec3_1, line.position2, vec3_2, -1 / segments);
            vec3.copy(vec3_4, line.position1);
            hermite(vec3_5, line.position1, vec3_1, line.position2, vec3_2, 1 / segments);
          }
          else
          {
            vec3.subtract(vec3_4, line.position1, line.intermediatePosition);
            vec3.subtract(vec3_5, line.position2, line.intermediatePosition);
            vec3.normalize(vec3_1, vec3_4);
            vec3.normalize(vec3_2, vec3_5);
            vec3.cross(vec3_0, vec3_4, vec3_5);
            const segmentAngle = Math.acos(vec3.dot(vec3_1, vec3_2)) / segments;
            // Bug (Tr2CurveLineSet.cpp:455-459, Matrix_inline.h:388-413; Carbon known defect CE-468): when the start and
            // end directions are collinear or opposite, the cross product is zero and Normalize answers zero, so
            // RotationMatrix is diag( cos( segmentAngle ) ): each step scales the direction instead of turning it, and
            // the arc shrinks toward the centre.
            // TransformNormal (Matrix_inline.h:580-586): the rotation has no translation and w 1, so transformMat4
            // gives the same values.
            vec3.transformMat4(vec3_3, vec3_4, rotationMatrix(mat4_0, vec3_0, -segmentAngle));
            rotationMatrix(mat4_0, vec3_0, segmentAngle);
            vec3.transformMat4(vec3_5, vec3_4, mat4_0);
          }
          vec4.copy(vec4_0, line.color1);
          for (let segment = 0; segment < segments; segment++)
          {
            const fraction = (segment + 1) / segments;
            if (curved) hermite(vec3_6, line.position1, vec3_1, line.position2, vec3_2, (segment + 2) / segments);
            else vec3.transformMat4(vec3_6, vec3_5, mat4_0);
            vec4.lerp(vec4_1, line.color1, line.color2, fraction);
            // Native temporary sums leave the relative directions untouched.
            // Translating float32 directions back would lose low bits each step.
            const points = curved ? segmentPoints : absolutePoints;
            if (!curved)
            {
              for (let index = 0; index < 4; index++) vec3.add(points[index], segmentPoints[index], line.intermediatePosition);
            }
            this.WriteLineVerticesToBuffer(points[1], vec4_0, segment / segments, points[2],
              vec4_1, fraction, points[0], points[3], id, floats, uints, at);
            at += 6 * LINE_FLOATS;
            includePoint(this.boundingSphere, points[1]);
            includePoint(this.boundingSphere, points[2]);
            // Fix (Tr2CurveLineSet.cpp:489-491; Carbon known defect CE-463): Carbon grows a sphered line's box by
            // its centre twice, so the box is a point while the sphere holds the arc; the port grows it by the
            // segment's ends.
            includeBox(this.minBounds, this.maxBounds, points[1]);
            includeBox(this.minBounds, this.maxBounds, points[2]);
            vec3.copy(vec3_3, vec3_4);
            vec3.copy(vec3_4, vec3_5);
            vec3.copy(vec3_5, vec3_6);
            vec4.copy(vec4_0, vec4_1);
          }
          this.currentSubmittedLineCount += segments;
        }
        else if (line.type === types.LINETYPE_PARTICLE)
        {
          for (let segment = 0; segment < segments; segment++)
          {
            this.WriteParticleVerticesToBuffer(line.position1, line.color1, segment / segments,
              line.position2, line.color2, segment / segments, id, floats, uints, at);
            at += 6 * LINE_FLOATS;
          }
          includePoint(this.boundingSphere, line.position1);
          includePoint(this.boundingSphere, line.position2);
          includeBox(this.minBounds, this.maxBounds, line.position1);
          includeBox(this.minBounds, this.maxBounds, line.position2);
          this.currentSubmittedLineCount += segments;
        }
      }
      const mapped = this._vertexBuffer.MapForWriting(context);
      if (Failed(mapped.result)) return false;
      mapped.data.set(this._vertexBytes.subarray(0, byteSize));
      this._vertexBuffer.UnmapForWriting(context);
      return true;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Writes native LineVertex records; float and uint views of the staging bytes and the first float's index replace
   * the LineVertex pointer. Integer color words and float stores retain the layout.
   * Carbon declaration: Tr2CurveLineSet::WriteLineVerticesToBuffer (trinity/trinity/Tr2CurveLineSet.h:180).
   *
   * @param {vec3} pos1 The segment's start point.
   * @param {vec4} col1 The colour at the start point.
   * @param {number} length1 The distance along the line at the start point.
   * @param {vec3} pos2 The segment's end point.
   * @param {vec4} col2 The colour at the end point.
   * @param {number} length2 The distance along the line at the end point.
   * @param {vec3} posPrev The previous segment's point, written for the start corners.
   * @param {vec3} posNext The next segment's point, written for the end corners.
   * @param {number} lineID The line the segment belongs to.
   * @param {Float32Array} floats The staging bytes as floats.
   * @param {Uint32Array} uints The staging bytes as 32-bit words, for the colours.
   * @param {number} at The first float of the six vertices.
   * @adapted JavaScript has no struct pointers: float and uint views and a float index address the LineVertex records
   * @carbon
   */
  WriteLineVerticesToBuffer(pos1, col1, length1, pos2, col2, length2, posPrev, posNext, lineID, floats, uints, at)
  {
    const line = this.lines[lineID], width = this.lineWidthFactor * line.width;
    const color1 = swizzleColor(col1), color2 = swizzleColor(col2);
    const multi = swizzleColor(line.multiColor), overlay = swizzleColor(line.overlayColor);
    for (let corner = 0; corner < 6; corner++, at += LINE_FLOATS)
    {
      const end = corner === 2 || corner >= 4;
      const position = end ? pos2 : pos1, neighbor = end ? posNext : posPrev;
      for (let axis = 0; axis < 3; axis++)
      {
        floats[at + axis] = position[axis];
        floats[at + 3 + axis] = (pos2[axis] - pos1[axis]) * (end ? -1 : 1);
        floats[at + 14 + axis] = neighbor[axis];
      }
      floats[at + 6] = corner === 0 || corner === 2 || corner === 5 ? -width : width;
      floats[at + 7] = end ? 1 : 0;
      floats[at + 8] = end ? length2 : length1;
      floats[at + 9] = line.multiColorBorder;
      floats[at + 10] = length2 - length1;
      floats[at + 11] = line.animationSpeed;
      floats[at + 12] = line.animationScale;
      floats[at + 13] = lineID;
      uints[at + 17] = end ? color2 : color1;
      uints[at + 18] = multi;
      uints[at + 19] = overlay;
    }
  }

  /**
   * Uses the shared CRT stream. Float and uint views replace the native pointer. As Carbon
   * (cpp:301-348), nextLineDir is not written: those bytes keep what the buffer held.
   *
   * @param {vec3} pos1 The segment's start point.
   * @param {vec4} col1 The colour at the start point.
   * @param {number} length1 The distance along the line at the start point.
   * @param {vec3} pos2 The segment's end point.
   * @param {vec4} col2 The colour at the end point.
   * @param {number} length2 The distance along the line at the end point.
   * @param {number} lineID The line the segment belongs to.
   * @param {Float32Array} floats The staging bytes as floats.
   * @param {Uint32Array} uints The staging bytes as 32-bit words, for the colours.
   * @param {number} at The first float of the six vertices.
   * @adapted JavaScript has no struct pointers: float and uint views and a float index address the records
   * @carbon
   */
  WriteParticleVerticesToBuffer(pos1, col1, length1, pos2, col2, length2, lineID, floats, uints, at)
  {
    const line = this.lines[lineID], width = this.lineWidthFactor * line.width;
    const random = carbonRandom.triFloatRandom01(), color1 = swizzleColor(col1), color2 = swizzleColor(col2);
    const multi = swizzleColor(line.multiColor), overlay = swizzleColor(line.overlayColor);
    for (let corner = 0; corner < 6; corner++, at += LINE_FLOATS)
    {
      const end = corner === 2 || corner >= 4;
      for (let axis = 0; axis < 3; axis++)
      {
        floats[at + axis] = pos1[axis];
        floats[at + 3 + axis] = pos2[axis] - pos1[axis];
        floats[at + 11 + axis] = line.intermediatePosition[axis];
      }
      floats[at + 6] = corner === 0 || corner === 2 || corner === 5 ? -width : width;
      floats[at + 7] = end ? width : -width;
      floats[at + 8] = end ? length2 : length1;
      floats[at + 9] = random;
      floats[at + 10] = length2 - length1;
      // Fix (Tr2CurveLineSet.cpp:328; Carbon known defect CE-462): Carbon writes the fourth vertex's colour without
      // SwizzleColor, so red and blue swap on that corner; the port swizzles all six.
      uints[at + 17] = end ? color2 : color1;
      uints[at + 18] = multi;
      uints[at + 19] = overlay;
    }
  }

  /**
   * Carbon's line sets participate in transparent sorting.
   *
   * @returns {boolean} Always true.
   * @implemented
   * @carbon
   */
  HasTransparentBatches()
  {
    return true;
  }

  /**
   * Collects transparent, additive, or picking lines through the native gates.
   *
   * @param {ITriRenderBatchAccumulator} accumulator The accumulator that receives the batch.
   * @param {number} batchType The `TriBatchType` requested.
   * @param {Tr2PerObjectData|null} perObjectData The per-object data the batch uses.
   * @param {number} _reason The `Tr2RenderReason`; ignored.
   * @implemented
   * @carbon
   */
  GetBatches(accumulator, batchType, perObjectData, _reason)
  {
    if (!this.display) return;
    if ((batchType === TriBatchType.TRIBATCHTYPE_TRANSPARENT && !this.additive) ||
      (batchType === TriBatchType.TRIBATCHTYPE_ADDITIVE && this.additive))
    {
      this.GetBatchImpl(accumulator, perObjectData, this.lineEffect);
    }
    else if (batchType === TriBatchType.TRIBATCHTYPE_PICKING && this.pickEffect)
    {
      this.GetBatchImpl(accumulator, perObjectData, this.pickEffect);
    }
  }

  /**
   * Submits the native non-indexed triangle batch. Renderer camera state lives
   * on the main context in JS.
   *
   * Fix (Tr2CurveLineSet.cpp:1122-1124, :655-664; Carbon known defect CE-464): Carbon packs the depth from the local
   * sphere centre, where GetSortValue transforms it to world space, so a moved set sorts by the wrong distance; the
   * port packs it from GetSortValue's distance.
   *
   * @param {ITriRenderBatchAccumulator} accumulator The accumulator that receives the batch.
   * @param {Tr2PerObjectData|null} perObjectData The per-object data the batch uses.
   * @param {Tr2Effect|null} effect The material to draw with; null draws nothing.
   * @adapted Ours: asks IsGood on the set and on the effect before the buffer checks
   * @carbon
   */
  GetBatchImpl(accumulator, perObjectData, effect)
  {
    if (!effect) return;
    // Registers with trinity on first use and renews it (Tr2DeviceResource.IsGood). Before the buffer checks: preparing builds them.
    const good = this.IsGood();
    // Asked with it, not after: renews what the effect holds, and skips it while its resource is not good.
    const effectGood = effect.IsGood();
    if (!good || !effectGood || !this._vertexBuffer.IsValid() || this._vertexDeclHandle === Tr2EffectStateManager.Unknown) return;
    const batch = new Tr2RenderBatch();
    batch.SetMaterial(effect);
    batch.SetPerObjectData(perObjectData);
    // cpp:1114-1117.
    const z = Math.min(Math.max(Math.fround(this.GetSortValue() / Tr2Renderer.GetFrustumRadius()), 0), 1);
    batch.depth = Math.fround(Math.fround(0xFFFFFFF) * Math.fround(1 - z)) >>> 0;
    batch.SetVertexDeclaration(this._vertexDeclHandle);
    batch.SetStreamSource(0, this._vertexBuffer, LINE_STRIDE);
    batch.SetDrawInstanced(6 * this.currentSubmittedLineCount, 1, 0, 0);
    accumulator.Commit(batch);
  }

  /**
   * Assigns the native line material without refilling the vertex stream.
   *
   * @param {Tr2Effect|null} effect The line material.
   * @implemented
   * @carbon
   */
  SetLineEffect(effect)
  {
    this.lineEffect = effect;
  }

  /**
   * Assigns the native picking material without refilling the vertex stream.
   *
   * @param {Tr2Effect|null} effect The picking material.
   * @implemented
   * @carbon
   */
  SetPickEffect(effect)
  {
    this.pickEffect = effect;
  }

  /**
   * Distance from the transformed local bound to the renderer's view (cpp:648-657).
   *
   * @returns {number} The distance plus `depthOffset`.
   * @implemented
   * @carbon
   */
  GetSortValue()
  {
    const { vec3_11 } = Tr2CurveLineSet.scratch;
    const viewPosition = Tr2Renderer.GetViewPosition();
    vec3_11[0] = this.boundingSphere[0];
    vec3_11[1] = this.boundingSphere[1];
    vec3_11[2] = this.boundingSphere[2];
    vec3.transformMat4(vec3_11, vec3_11, this.worldTransform);
    const dx = viewPosition[0] - vec3_11[0];
    const dy = viewPosition[1] - vec3_11[1];
    const dz = viewPosition[2] - vec3_11[2];
    return Math.sqrt(dx * dx + dy * dy + dz * dz) + this.depthOffset;
  }

  /**
   * Carbon's base intentionally supplies no scene-specific constants.
   *
   * @param {ITriRenderBatchAccumulator} _accumulator The accumulator; ignored.
   * @returns {null} Always null.
   * @implemented
   * @carbon
   */
  GetPerObjectData(_accumulator)
  {
    return null;
  }

  /**
   * Carbon ITr2Pickable identity for every line primitive.
   *
   * @param {number} _areaId The area ID; ignored.
   * @returns {Tr2CurveLineSet} This line set.
   * @implemented
   * @carbon
   */
  GetID(_areaId)
  {
    return this;
  }

  /**
   * Dispatches the selected pick categories through the same batch contract.
   *
   * @param {ITriRenderBatchAccumulator} batches The accumulator that receives the batches.
   * @param {number} [pickTypes] `Tr2PickType` bits; `TR2_PICK_TYPE_DEFAULT` by default.
   * @param {Tr2PerObjectData|null} [perObjectData=null] The per-object data the batches use.
   * @implemented
   * @carbon
   */
  GetPickingBatches(batches, pickTypes = TR2_PICK_TYPE_DEFAULT, perObjectData = null)
  {
    if (pickTypes & Tr2PickType.PICK_TYPE_PICKING)
    {
      this.GetBatches(batches, TriBatchType.TRIBATCHTYPE_PICKING, perObjectData);
    }
    if (pickTypes & Tr2PickType.PICK_TYPE_OPAQUE)
    {
      this.GetBatches(batches, TriBatchType.TRIBATCHTYPE_OPAQUE, perObjectData);
    }
    if (pickTypes & Tr2PickType.PICK_TYPE_TRANSPARENT)
    {
      this.GetBatches(batches, TriBatchType.TRIBATCHTYPE_TRANSPARENT, perObjectData);
      this.GetBatches(batches, TriBatchType.TRIBATCHTYPE_ADDITIVE, perObjectData);
    }
  }

  /**
   * Sets Carbon's additive-pass selector.
   *
   * @param {boolean} value Whether the lines draw in the additive pass.
   * @implemented
   * @carbon
   */
  SetAdditiveFlag(value)
  {
    this.additive = !!value;
  }

  /**
   * Sets Carbon's dynamic CPU-update policy.
   *
   * @param {boolean} value The dynamic flag.
   * @implemented
   * @carbon
   */
  SetDynamicFlag(value)
  {
    this.dynamic = !!value;
  }

  /**
   * Appends one tessellated segment's vertices to the line buffer.
   *
   * @param {Tr2CurveLineSetLineData} line The line record to store.
   * @returns {number} The line's ID: a freed ID when one is available, otherwise a new one.
   * @carbon
   */
  _addLineData(line)
  {
    if (this.emptyLineID.length === 0)
    {
      this.lines.push(line);
      return this.lines.length - 1;
    }
    const id = this.emptyLineID.pop();
    this.lines[id] = line;
    return id;
  }

  /**
   * Builds a line record from its endpoints, colours and width.
   *
   * @param {number} type The `LineType`.
   * @param {vec3} position1 The start position.
   * @param {vec4} color1 The colour at the start position.
   * @param {vec3} position2 The end position.
   * @param {vec4} color2 The colour at the end position.
   * @param {vec3} intermediatePosition The intermediate position: the control point, or the sphere centre.
   * @param {number} width The line width.
   * @param {number} numOfSegments The number of segments.
   * @returns {Tr2CurveLineSetLineData} The new line record.
   */
  _createLine(type, position1, color1, position2, color2, intermediatePosition, width, numOfSegments)
  {
    // Carbon fills a LineData the same way in each Add method (cpp:723-742).
    const newLine = new Tr2CurveLineSetLineData();
    newLine.type = type;
    vec3.copy(newLine.position1, position1);
    vec4.copy(newLine.color1, color1);
    vec3.copy(newLine.position2, position2);
    vec4.copy(newLine.color2, color2);
    vec3.copy(newLine.intermediatePosition, intermediatePosition);
    newLine.width = width;
    newLine.multiColorBorder = -1;
    newLine.animationScale = 1;
    newLine.numOfSegments = numOfSegments;
    return newLine;
  }

  /**
   * Whether a line identifier still refers to a live line.
   *
   * @param {number} id The line ID.
   * @returns {boolean} True for an in-range integer ID whose line is not invalid.
   * @carbon
   */
  _isValidLineID(id)
  {
    return Number.isInteger(id) && id >= 0 && id < this.lines.length && this.lines[id].type !== Tr2CurveLineSet.LineType.LINETYPE_INVALID;
  }

  static scratch = {
    vec3_0: vec3.create(),
    vec3_1: vec3.create(),
    vec3_2: vec3.create(),
    vec3_3: vec3.create(),
    vec3_4: vec3.create(),
    vec3_5: vec3.create(),
    vec3_6: vec3.create(),
    vec3_7: vec3.create(),
    vec3_8: vec3.create(),
    vec3_9: vec3.create(),
    vec3_10: vec3.create(),
    vec3_11: vec3.create(),
    vec4_0: vec4.create(),
    vec4_1: vec4.create(),
    mat4_0: mat4.create()
  };

  static _segmentPoints = [3, 4, 5, 6].map(index => Tr2CurveLineSet.scratch[`vec3_${index}`]);

  static _absolutePoints = [7, 8, 9, 10].map(index => Tr2CurveLineSet.scratch[`vec3_${index}`]);

  static _declaration = new Tr2VertexDefinition();

  /** @carbon */
  static LineType = Object.freeze({
    LINETYPE_INVALID: 0,
    LINETYPE_STRAIGHT: 1,
    LINETYPE_SPHERED: 2,
    LINETYPE_CURVED: 3,
    LINETYPE_PARTICLE: 4,
  });


  /**
   * Carbon Tr2CurveLineSet::LineData (private, h:106-121).
   *
   * @carbon
   */
  static LineData = Tr2CurveLineSetLineData;


  /**
   * Carbon GetDescription (Tr2DeviceResource.h:33-38, TRINITYDEV): the resource's description
   * for device diagnostics.
   *
   * @adapted returned rather than written to an output string, as the other
   *   resource descriptions are (TriDebugResourceHelper.GetDescription).
   * @returns {string} "<Unknown>" unless a resource says otherwise.
   * @delegates Tr2DeviceResource#GetDescription
   */
  GetDescription()
  {
    return Tr2DeviceResource.prototype.GetDescription.call(this);
  }

  /**
   * Carbon PrepareResources (Tr2DeviceResource.cpp:21-33): creates the resource's device
   * objects through OnPrepareResources, but only while resource creation is
   * allowed - nothing is created in the middle of an attempted reset, and
   * that counts as success.
   *
   * @implemented
   * @returns {boolean} False when OnPrepareResources fails.
   * @delegates Tr2DeviceResource#PrepareResources
   */
  PrepareResources()
  {
    return Tr2DeviceResource.prototype.PrepareResources.call(this);
  }

  /**
   * Renews use and answers readiness, without preparing device objects.
   *
   * Use-driven device residency; Carbon retains resources until destruction.
   * @returns {boolean} Whether device resources are prepared.
   * @delegates Tr2DeviceResource#IsGood
   */
  IsGood()
  {
    return Tr2DeviceResource.prototype.IsGood.call(this);
  }

  /**
   * Stamps use and registers for device-tick preparation; destroyed resources stay dead.
   *
   * Use-driven device residency; Carbon retains resources until destruction.
   * @returns {void}
   * @delegates Tr2DeviceResource#KeepAlive
   */
  KeepAlive()
  {
    return Tr2DeviceResource.prototype.KeepAlive.call(this);
  }
}

// ITr2Pickable is not yet a registered JS contract; keep its existing methods.
