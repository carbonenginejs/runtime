// Source: trinity/trinity/Eve/SpaceObject/Children/LineSetPaths/EveCircle.h
// Source: trinity/trinity/Eve/SpaceObject/Children/LineSetPaths/EveCircle.cpp
// Source: trinity/trinity/Eve/SpaceObject/Children/LineSetPaths/EveCircle_Blue.cpp
import { exposure as be } from "#be";
import { IsMatch } from "#blue";
import { IInitialize } from "../../../../blue/exposure/IInitialize.js";
import { INotify } from "../../../../blue/exposure/INotify.js";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { sph3 } from "#math/sph3";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { type } from "#schema";
import { ITr2DebugRenderer2, Tr2DebugColor, Tr2DebugObjectReference } from "#interfaces";
import { IEveLineSetPath } from "./IEveLineSetPath.js";
import { Tr2Renderer } from "../../../core/Tr2Renderer.js";
import { EveChildTransform } from "../EveChildTransform.js";

// Debug-drawing scratch (debug rendering is single-threaded).
const DEBUG_TRANSFORM = mat4.create();
const DEBUG_POINT_TRANSFORM = mat4.create();
const DEBUG_SPHERE = vec4.create();


/**
 * Line-set path shaped as a ring: samples a circle of circleRadius, optionally
 * distorted per quadrant, and emits the resulting chain as line segments.
 */
@be.define({
  name: "EveCircle",
  // EveCircle.h:8-12: the C++ base list, in Carbon's order.
  inherit: [ IEveLineSetPath, EveChildTransform, INotify, IInitialize ],
  // EveCircle_Blue.cpp:10-55, in Carbon's order.
  interfaces: [ IEveLineSetPath, INotify ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "display", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "translation", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "rotation", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "scaling", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "isVisible", be.READ ],
    [ be.ATTR, "circleRadius", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "circleDistort", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "numSegments", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "completeness", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "startPoint", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "lineWidth", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "scaleSegmentsByCompleteness", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "scaleEndpoints", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "billboardObjects", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "objectScale", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "movementSpeed", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "animValue", be.READ ]
  ]
})
export class EveCircle extends IEveLineSetPath
{
  @type.string
  name = "";

  @type.boolean
  display = true;


  @type.vec3
  translation = vec3.create();


  @type.quat
  rotation = quat.create();


  @type.vec3
  scaling = vec3.fromValues(1, 1, 1);

  @type.boolean
  isVisible = true;


  @type.float32
  circleRadius = 100;


  @type.vec4
  circleDistort = vec4.fromValues(1, 0, 1, 0);


  @type.float32
  numSegments = 64;


  @type.float32
  completeness = 1;


  @type.float32
  startPoint = 0;


  @type.float32
  lineWidth = 1;


  @type.boolean
  scaleSegmentsByCompleteness = false;


  @type.boolean
  scaleEndpoints = true;


  @type.boolean
  billboardObjects = false;

  @type.vec3
  objectScale = vec3.fromValues(1, 1, 1);

  @type.float32
  movementSpeed = 0;

  @type.float32
  animValue = 0;

  /** @carbon */
  _points = [];

  /** @carbon */
  _parentTransform = mat4.create();

  /** @carbon */
  _boundingSphere = vec4.create();

  /** @carbon */
  _meshSize = 0;

  /** @carbon */
  _regeneratePoints = true;

  /**
   * Marks the point chain dirty so the first update regenerates it.
   *
   * @implemented
   * @carbon
   */

  Initialize()
  {
    this._regeneratePoints = true;
    return true;
  }

  /**
   * Clamps completeness to 0..2 and numSegments to 1..128, wraps startPoint into
   * one turn, then marks the point chain dirty.
   *
   * @implemented
   * @carbon
   */

  OnModified(propertyName)
  {
    if (IsMatch(propertyName, "completeness")) this.completeness = Math.min(2, Math.max(0, this.completeness));
    if (IsMatch(propertyName, "numSegments")) this.numSegments = Math.min(128, Math.max(1, this.numSegments));
    if (IsMatch(propertyName, "startPoint")) this.startPoint %= 1;
    this._regeneratePoints = true;
    return true;
  }

  /**
   * Advances the scroll animation value by movementSpeed times the frame delta
   * (wrapped into 0..1) and, when the points are dirty, regenerates them and the
   * bounding sphere; returns whether a regeneration ran.
   *
   * @adapted
   * @carbon
   */

  Update(updateContext, _params = null)
  {
    if (this.movementSpeed !== 0)
    {
      this.animValue = (this.animValue + this.movementSpeed * EveCircle._getDeltaT(updateContext)) % 1;
    }
    if (!this._regeneratePoints)
    {
      return false;
    }
    this.GeneratePoints();
    this.CalculateBoundingSphere();
    return true;
  }

  /**
   * Samples the ring into the point chain across the arc selected by completeness and startPoint, rotated by the animation value, with circleDistort applied as a per-quadrant Y offset; also refreshes the world transform. Does nothing when fewer than two segments are requested.
   *
   * @adapted
   * @param {Float32Array} [parentTransform] - a non-identity matrix is used and cached, so later identity calls reuse the last real parent transform
   * @carbon
   */

  GeneratePoints(parentTransform = mat4.create())
  {
    const segmentCount = this._getSegmentCount();
    if (segmentCount <= 1)
    {
      return;
    }
    if (!mat4.exactEquals(parentTransform, EveCircle._identityMatrix))
    {
      this.UpdateTransform(parentTransform);
      mat4.copy(this._parentTransform, parentTransform);
    }
    else
    {
      this.UpdateTransform(this._parentTransform);
    }
    const totalArc = (1 - Math.abs(this.completeness - 1)) * Math.PI * 2;
    const startOffset = this.startPoint * Math.PI * 2 + Math.max(this.completeness - 1, 0) * Math.PI * 2 + totalArc / (2 * segmentCount);
    const points = [];
    for (let i = 0; i < segmentCount; i++)
    {
      const location = startOffset + totalArc * (i / segmentCount + this.animValue / segmentCount);
      const sin = Math.sin(location);
      const cos = Math.cos(location);
      let y = 0;
      if (this.circleDistort[1] !== 0 || this.circleDistort[3] !== 0)
      {
        const distort1 = sin < 0 ? this.circleDistort[0] : this.circleDistort[2];
        const distort2 = cos < 0 ? this.circleDistort[3] : this.circleDistort[1];
        y = sin * sin * this.circleRadius * distort1 + cos * cos * this.circleRadius * distort2;
      }
      points.push(vec3.fromValues(cos * this.circleRadius, y, sin * this.circleRadius));
    }
    this._points = points;
    this._regeneratePoints = false;
  }

  /**
   * Number of generated points; zero until GeneratePoints has run.
   *
   * @adapted
   * @carbon
   */

  GetPointCount()
  {
    return this._points.length;
  }

  /**
   * Sets the local bounding sphere to the origin with radius circleRadius + lineWidth + meshSize.
   *
   * @adapted
   * @param {Number} [meshSize] - a non-zero value is remembered and reused on later zero-argument calls
   * @carbon
   */

  CalculateBoundingSphere(meshSize = 0, _reCalculateChildren = true)
  {
    if (meshSize !== 0)
    {
      this._meshSize = meshSize;
    }
    else if (this._meshSize !== 0)
    {
      meshSize = this._meshSize;
    }
    vec4.set(this._boundingSphere, 0, 0, 0, this.circleRadius + this.lineWidth + meshSize);
  }

  /**
   * Returns the cached bounding sphere moved through the path's local transform.
   *
   * @adapted
   * @param {Float32Array} out - caller-owned
   * @returns {Float32Array} out
   * @carbon
   */

  GetBoundingSphere(out)
  {
    return sph3.transformMat4(out, this._boundingSphere, this.localTransform);
  }

  /**
   * Tests the bounding sphere, placed by the local transform under the given
   * system location, against the frustum and stores the result in isVisible; a
   * non-displayed path returns early and keeps its previous flag.
   *
   * @adapted
   * @carbon
   */

  UpdateVisibility(frustum, _parentLod = null, systemLocation = mat4.create())
  {
    if (!this.display)
    {
      return;
    }
    this.isVisible = false;
    // Carbon (row-vector): m_localTransform * systemLocation - local first.
    const transform = mat4.multiply(mat4.create(), systemLocation, this.localTransform);
    const sphere = sph3.transformMat4(vec4.create(), this._boundingSphere, transform);
    this.isVisible = !!frustum.IsSphereVisible(sphere);
  }

  /**
   * Emits one straight line per segment into the line set (regenerating dirty
   * points first), optionally animated at scrollSpeed; the wrap-around segment
   * closing the ring is skipped unless completeness is exactly 1.
   *
   * @adapted
   * @carbon
   */

  AddLinesToSet(lineSet, color, animColor, scrollSpeed = 0)
  {
    if (!this.display || !this.isVisible)
    {
      return;
    }
    if (this._regeneratePoints)
    {
      this.GeneratePoints();
      this.CalculateBoundingSphere();
    }
    const segmentCount = Math.min(this._getSegmentCount(), this._points.length);
    for (let i = 0; i < segmentCount; i++)
    {
      const next = (i + 1) % segmentCount;
      if (this.completeness !== 1 && next === 0)
      {
        continue;
      }
      const start = EveCircle._transformPoint(this._points[i], this.localTransform);
      const end = EveCircle._transformPoint(this._points[next], this.localTransform);
      const id = lineSet.AddStraightLine(start, color, end, color, this.lineWidth);
      if (scrollSpeed !== 0)
      {
        lineSet.ChangeLineAnimation(id, animColor, scrollSpeed, 1);
      }
    }
  }

  /**
   * Writes the native transposed instance transforms (12 floats at stride 48).
   * A { view: DataView, offset: byteOffset } cursor replaces uint8_t*& and is
   * advanced for every point, including invisible zero-scale records. Matrix
   * products reverse Carbon's row-vector operands; packing transposes once.
   * JS scalar intermediates are not claimed SIMD/libm byte-identical.
   *
   * @adapted
   * @carbon
   */

  UpdateBuffer(renderContext, cursor, systemLocation, stride)
  {
    if (!this.isVisible || !this.display)
    {
      for (let point = 0; point < this._points.length; point++)
      {
        for (let index = 0; index < stride / 4; index++) cursor.view.setFloat32(cursor.offset + index * 4, index === 15 ? 1 : 0, true);
        cursor.offset += stride;
      }
      return;
    }
    const { vec3_0, vec3_1, vec3_2, vec3_3, vec3_4, quat_0, quat_1, mat4_0, mat4_1, mat4_2 } = EveCircle.scratch;
    for (let count = 0; count < this._points.length; count++)
    {
      let sizeMod = 1;
      if (this.scaleEndpoints && this.completeness !== 1)
      {
        if (count + 2 >= this._points.length) sizeMod = 1 - this.animValue;
        if (count === 0) sizeMod *= this.animValue;
        sizeMod = Math.max(0.01, sizeMod);
      }
      const nextPoint = count + 1 >= this._points.length ? 0 : count + 1;
      vec3.lerp(vec3_0, this._points[count], this._points[nextPoint], this.animValue);
      if (!this.billboardObjects)
      {
        const farPoint = nextPoint + 1 >= this._points.length ? 0 : nextPoint + 1;
        vec3.lerp(vec3_1, this._points[nextPoint], this._points[farPoint], this.animValue);
        vec3.subtract(vec3_1, vec3_1, vec3_0);
      }
      if (this.billboardObjects)
      {
        // Carbon: localTransform * systemLocation, local first.
        mat4.multiply(mat4_0, systemLocation, this.localTransform);
        mat4.decomposeCarbon(mat4_0, quat_1, vec3_3, vec3_4);
        mat4.fromQuat(mat4_1, quat_1);
        mat4.invert(mat4_1, mat4_1);
        vec3.transformMat4(vec3_1, vec3_0, mat4_0);
        vec3.subtract(vec3_1, Tr2Renderer.GetViewPosition(), vec3_1);
        vec3.transformMat4(vec3_1, vec3_1, mat4_1);
      }
      quat.arcFromForwardCarbon(quat_0, vec3_1);
      vec3.scale(vec3_2, this.objectScale, sizeMod);
      mat4.fromRotationTranslationScale(mat4_0, quat_0, vec3_0, vec3_2);
      // Carbon: TransformationMatrix(scale, rotation, translation) * localTransform.
      mat4.multiply(mat4_2, this.localTransform, mat4_0);
      for (let index = 0; index < stride / 4; index++)
      {
        cursor.view.setFloat32(cursor.offset + index * 4, mat4_2[(index % 4) * 4 + Math.floor(index / 4)], true);
      }
      cursor.offset += stride;
    }
  }

  /**
   * Carbon declares no circle-specific debug options (cpp:269-271).
   *
   * @adapted
   * @carbon
   */

  GetDebugOptions(_options)
  {
  }

  /**
   * Carbon EveCircle::RenderDebugInfo (cpp:273-291): under the "LineSets"
   * option, the bounding sphere (with "Bounding Sphere") and a small sphere on
   * every generated point, placed by the local transform under the system
   * location.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer
   * @param {mat4} systemLocation
   * @carbon
   */

  RenderDebugInfo(renderer, systemLocation)
  {
    if (!renderer.HasOption(this, "LineSets"))
    {
      return;
    }

    const { Wireframe } = ITr2DebugRenderer2.Effect;
    // Carbon (row-vector): m_localTransform * systemLocation - local first.
    const transform = mat4.multiply(DEBUG_TRANSFORM, systemLocation, this.localTransform);

    if (renderer.HasOption(this, "Bounding Sphere"))
    {
      const sphere = sph3.transformMat4(DEBUG_SPHERE, this._boundingSphere, transform);
      renderer.DrawSphere__CenterRadius(Tr2DebugObjectReference.create__Object(this), sphere, sphere[3], 4, Wireframe, Tr2DebugColor.create__Uint32(0xaaaaaaff));
    }

    for (const point of this._points)
    {
      // Carbon (row-vector): TranslationMatrix(point) * m_localTransform * systemLocation.
      mat4.translate(DEBUG_POINT_TRANSFORM, transform, point);
      renderer.DrawSphere__TransformRadius(Tr2DebugObjectReference.create__Object(this), DEBUG_POINT_TRANSFORM, this._boundingSphere[3] / 100, 4, Wireframe, Tr2DebugColor.create__Uint32(0xffffffff));
    }
  }

  /**
   * Rounded segment count, scaled down by how far completeness is from a full
   * sweep when scaleSegmentsByCompleteness is set.
   */
  _getSegmentCount()
  {
    const completenessScale = 1 - Math.abs(this.completeness - 1);
    return Math.trunc(this.scaleSegmentsByCompleteness ? (this.numSegments + 0.5) * completenessScale : this.numSegments + 0.5);
  }

  static scratch = {
    vec3_0: vec3.create(),
    vec3_1: vec3.create(),
    vec3_2: vec3.create(),
    vec3_3: vec3.create(),
    vec3_4: vec3.create(),
    quat_0: quat.create(),
    quat_1: quat.create(),
    mat4_0: mat4.create(),
    mat4_1: mat4.create(),
    mat4_2: mat4.create()
  };

  static _identityMatrix = mat4.create();

  /**
   * Reads the native frame delta without replacing nonfinite values.
   */
  static _getDeltaT(context)
  {
    return context.GetDeltaT();
  }

  /**
   * Returns a newly allocated vector holding the point moved through the given
   * transform.
   */
  static _transformPoint(point, transform)
  {
    return vec3.transformMat4(vec3.create(), point, transform);
  }
}

// EveCircle_Blue.cpp: native exposure.
