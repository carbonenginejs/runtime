// Source: trinity/trinity/Eve/SpaceObject/Children/LineSetPaths/EveBezierCurve.h
// Source: trinity/trinity/Eve/SpaceObject/Children/LineSetPaths/EveBezierCurve.cpp
// Source: trinity/trinity/Eve/SpaceObject/Children/LineSetPaths/EveBezierCurve_Blue.cpp
import { exposure as be } from "#be";
import { IsMatch } from "#blue";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { INotify } from "#exposure/interfaces/INotify";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { sph3 } from "#math/sph3";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { meta, type } from "#schema";
import { ITr2DebugRenderer2 } from "../../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../../../blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../../../blue/interfaces/Tr2DebugObjectReference.js";
import { IEveLineSetPath } from "./IEveLineSetPath.js";
import { Tr2Renderer } from "../../../core/Tr2Renderer.js";
import { EveChildTransform } from "../EveChildTransform.js";

// Debug-drawing scratch (debug rendering is single-threaded).
const DEBUG_TRANSFORM = mat4.create();
const DEBUG_POINT_TRANSFORM = mat4.create();
const DEBUG_SPHERE = vec4.create();
const DEBUG_POSITION = vec3.create();


/**
 * Line-set path shaped as a quadratic Bezier: samples the curve between two
 * endpoints through one control point and emits the resulting chain as line
 * segments.
 */
@be.define({
  name: "EveBezierCurve",
  // EveBezierCurve.h:8-12: the C++ base list, in Carbon's order.
  inherit: [ IEveLineSetPath, EveChildTransform, INotify, IInitialize ],
  // EveBezierCurve_Blue.cpp:12-62, in Carbon's order.
  interfaces: [ IEveLineSetPath, INotify ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "display", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "translation", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "rotation", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "scaling", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "isVisible", be.READ ],
    [ be.ATTR, "point1", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "point2", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "bezierPoint", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "completeness", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "segments", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "segmentOffset", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "lineWidth", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "scaleSegmentsByCompleteness", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "scaleEndpoints", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "billboardObjects", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "objectScale", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "movementSpeed", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "animValue", be.READ ]
  ]
})
export class EveBezierCurve extends IEveLineSetPath
{
  // Inherited from EveChildTransform (trinity/trinity/Eve/SpaceObject/Children/EveChildTransform.h:20-33)
  /** @carbon */
  translation = vec3.create();

  /** @carbon */
  scaling = vec3.fromValues(1, 1, 1);

  /** @carbon */
  rotation = quat.create();

  /** @carbon */
  localTransform = mat4.create();

  /** @carbon */
  worldTransform = mat4.create();

  /** @carbon */
  staticTransform = false;

  /** @carbon */
  useSRT = true;

  /** @carbon */
  useStaticRotation = false;

  /** @carbon */
  useStaticScale = false;

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  name = "";

  /** m_display (bool) [READWRITE, PERSIST] */
  @type.boolean
  display = true;

  /** m_isVisible (bool) [READ] */
  @type.boolean
  isVisible = true;


  /** m_point1 (Vector3) [READWRITE, PERSIST, NOTIFY] */
  @type.vec3
  @meta.ui({
    group: "Options"
  })
  point1 = vec3.create();


  /** m_point2 (Vector3) [READWRITE, PERSIST, NOTIFY] */
  @type.vec3
  @meta.ui({
    group: "Options"
  })
  point2 = vec3.create();


  /** m_bezierPoint (Vector3) [READWRITE, PERSIST, NOTIFY] */
  @type.vec3
  @meta.ui({
    group: "Options"
  })
  bezierPoint = vec3.create();


  /** m_completeness (float) [READWRITE, PERSIST, NOTIFY] */
  @type.float32
  @meta.ui({
    group: "Options"
  })
  completeness = 1;


  /** m_segments (float) [READWRITE, PERSIST, NOTIFY] */
  @type.float32
  @meta.ui({
    group: "Options"
  })
  segments = 24;


  /** m_segmentOffset (float) [READWRITE, PERSIST, NOTIFY] */
  @type.float32
  @meta.ui({
    group: "Options"
  })
  segmentOffset = 0;


  /** m_lineWidth (float) [READWRITE, PERSIST, NOTIFY] */
  @type.float32
  @meta.ui({
    group: "lineRender-Options"
  })
  lineWidth = 1;


  /** m_scaleSegmentsByCompleteness (bool) [READWRITE, PERSIST, NOTIFY] */
  @type.boolean
  @meta.ui({
    group: "Mesh-Options"
  })
  scaleSegmentsByCompleteness = true;


  /** m_scaleEndpoints (bool) [READWRITE, PERSIST, NOTIFY] */
  @type.boolean
  @meta.ui({
    group: "Mesh-Options"
  })
  scaleEndpoints = true;


  /** m_billboardObjects (bool) [READWRITE, PERSIST, NOTIFY] */
  @type.boolean
  @meta.ui({
    group: "Mesh-Options"
  })
  billboardObjects = true;

  /** m_objectScale (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  @meta.ui({
    group: "Mesh-Options"
  })
  objectScale = vec3.fromValues(1, 1, 1);

  /** m_movementSpeed (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Mesh-Options"
  })
  movementSpeed = 0;

  /** m_animValue (float) [READ] */
  @type.float32
  @meta.ui({
    group: "Mesh-Options"
  })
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
   * @returns {boolean} Always true.
   * @implemented
   * @carbon
   */
  Initialize()
  {
    this._regeneratePoints = true;
    return true;
  }

  /**
   * Clamps completeness to 0..2, segments to 1..128 and segmentOffset to 0..1,
   * then marks the point chain dirty.
   *
   * @param {*} propertyName The changed member, matched with IsMatch against the clamped fields.
   * @returns {boolean} Always true.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(propertyName)
  {
    if (IsMatch(propertyName, "completeness")) this.completeness = Math.min(2, Math.max(0, this.completeness));
    if (IsMatch(propertyName, "segments")) this.segments = Math.min(128, Math.max(1, this.segments));
    if (IsMatch(propertyName, "segmentOffset")) this.segmentOffset = Math.min(1, Math.max(0, this.segmentOffset));
    this._regeneratePoints = true;
    return true;
  }

  /**
   * Advances the scroll animation value by movementSpeed times the frame delta
   * (wrapped into 0..1) and, when the points are dirty, regenerates them and the
   * bounding sphere; returns whether a regeneration ran.
   *
   * @param {object} updateContext Scene-wide EveUpdateContext; supplies the frame delta time.
   * @param {object|null} [_params] EveChildUpdateParams; unused.
   * @returns {boolean} Whether the points were regenerated.
   * @implemented
   * @carbon
   */
  Update(updateContext, _params = null)
  {
    if (this.movementSpeed !== 0)
    {
      this.animValue = (this.animValue + this.movementSpeed * EveBezierCurve._getDeltaT(updateContext)) % 1;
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
   * Samples the quadratic Bezier into the point chain across the sub-range selected by completeness, shifted by segmentOffset, and refreshes the world transform. Does nothing when fewer than two segments are requested.
   *
   * @implemented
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
    if (!mat4.exactEquals(parentTransform, EveBezierCurve._identityMatrix))
    {
      this.UpdateTransform(parentTransform);
      mat4.copy(this._parentTransform, parentTransform);
    }
    else
    {
      this.UpdateTransform(this._parentTransform);
    }
    const lower = Math.min(this.completeness, 1);
    const upper = Math.max(0, this.completeness - 1);
    const points = [];
    for (let i = 0; i < segmentCount; i++)
    {
      const sourceT = i / segmentCount + this.segmentOffset / segmentCount;
      const t = sourceT * (lower - upper) + upper;
      const inverse = 1 - t;
      const a = inverse * inverse;
      const b = 2 * inverse * t;
      const c = t * t;
      points.push(vec3.fromValues(
        a * this.point1[0] + b * this.bezierPoint[0] + c * this.point2[0],
        a * this.point1[1] + b * this.bezierPoint[1] + c * this.point2[1],
        a * this.point1[2] + b * this.bezierPoint[2] + c * this.point2[2]
      ));
    }
    this._points = points;
    this._regeneratePoints = false;
  }

  /**
   * Number of generated points; zero until GeneratePoints has run.
   *
   * @returns {number} The number of generated points.
   * @adapted JavaScript has no reference out-parameters for numbers: the count is returned.
   * @carbon
   */
  GetPointCount()
  {
    return this._points.length;
  }

  /**
   * Recomputes the local bounding sphere around the three control points, padded by the mesh size of the billboard objects riding the path.
   *
   * @implemented
   * @param {number} [meshSize] - a non-zero value is remembered and reused on later zero-argument calls
   * @param {boolean} [_reCalculateChildren] - unused; a single path has no children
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
    const center = vec3.scale(vec3.create(), vec3.add(vec3.create(), vec3.add(vec3.create(), this.point1, this.point2), this.bezierPoint), 1 / 3);
    const radiusSquared = Math.max(
      vec3.squaredDistance(this.point1, center),
      vec3.squaredDistance(this.point2, center),
      vec3.squaredDistance(this.bezierPoint, center)
    );
    vec4.set(this._boundingSphere, center[0], center[1], center[2], Math.sqrt(radiusSquared) + meshSize);
  }

  /**
   * Returns the cached bounding sphere moved through the path's local transform.
   *
   * @implemented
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
   * @param {object} frustum The TriFrustum the sphere is tested against.
   * @param {number|null} [_parentLod] LOD of the owner space object; unused.
   * @param {mat4} [systemLocation] The line set's world transform, composed with the local transform.
   * @implemented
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
   * is skipped while completeness is below 1, and the last segment ends exactly
   * on point2 rather than on an interpolated sample.
   *
   * @param {object} lineSet The line set that receives the lines.
   * @param {vec4} color The line color.
   * @param {vec4} animColor The animation color, used when scrollSpeed is not 0.
   * @param {number} [scrollSpeed] The line animation speed; 0 adds no animation.
   * @implemented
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
      if (next === 0 && this.completeness < 1)
      {
        continue;
      }
      const start = EveBezierCurve._transformPoint(this._points[i], this.localTransform);
      const endPoint = next === 0 ? this.point2 : this._points[next];
      const end = EveBezierCurve._transformPoint(endPoint, this.localTransform);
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
   * Fix (EveBezierCurve.cpp:251-259; Carbon known defect CE-23): Carbon aims the last two samples at point2 transformed
   * by m_worldTransform while every other sample stays in path space and the instance matrix then takes
   * m_localTransform (cpp:283), so under a curve transform those instances leave the curve. Here point2 stays in path
   * space, as the lines draw it (cpp:197).
   *
   * @param {object} renderContext The render context; unused.
   * @param {{view: DataView, offset: number}} cursor The write cursor; advanced by stride per point.
   * @param {mat4} systemLocation The line set's world transform.
   * @param {number} stride Bytes per instance record.
   * @adapted typed arrays for views: a DataView cursor replaces the advancing uint8_t pointer; fixes CE-23 (point2 in
   *   path space).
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
    const { vec3_0, vec3_1, vec3_2, vec3_3, vec3_4, quat_0, quat_1, mat4_0, mat4_1, mat4_2 } = EveBezierCurve.scratch;
    for (let count = 0; count < this._points.length; count++)
    {
      let sizeMod = 1;
      if (this.scaleEndpoints)
      {
        const completenessCount = this.completeness < 1 ? count + 2 : count + 1;
        if (completenessCount >= this._points.length) sizeMod = 1 - this.animValue;
        if (count === 0) sizeMod *= this.animValue;
        sizeMod = Math.max(0.01, sizeMod);
      }
      const nextPoint = count + 1 >= this._points.length ? 0 : count + 1;
      if (nextPoint === 0)
      {
        if (this.completeness < 1)
        {
          for (let index = 0; index < stride / 4; index++) cursor.view.setFloat32(cursor.offset + index * 4, index === 15 ? 1 : 0, true);
          cursor.offset += stride;
          continue;
        }
        // Fix (cpp:251-252; CE-23): point2 in path space, where Carbon transforms it by m_worldTransform.
        vec3.lerp(vec3_0, this._points[count], this.point2, this.animValue);
        vec3.subtract(vec3_1, this.point2, vec3_0);
      }
      else
      {
        if (nextPoint + 1 === this._points.length)
        {
          // Fix (cpp:258; CE-23): point2 in path space.
          vec3.lerp(vec3_2, this._points[nextPoint], this.point2, Math.min(1, this.completeness));
          vec3.lerp(vec3_2, this._points[nextPoint], vec3_2, this.animValue * this.animValue);
        }
        else
        {
          vec3.lerp(vec3_2, this._points[nextPoint], this._points[nextPoint + 1], this.animValue);
        }
        vec3.lerp(vec3_0, this._points[count], this._points[nextPoint], this.animValue);
        vec3.subtract(vec3_1, vec3_2, vec3_0);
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
   * Carbon declares no Bezier-specific debug options (cpp:292-295).
   *
   * @param {Set<string>} _options The caller's option set; unused.
   * @implemented
   * @carbon
   */
  GetDebugOptions(_options)
  {
  }

  /**
   * Carbon EveBezierCurve::RenderDebugInfo (cpp:296-321): under the
   * "LineSets" option, the bounding sphere (with "Bounding Sphere"), markers on
   * the bezier point, both endpoints and the translation, and a small sphere on
   * every generated point, all placed by the local transform under the system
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

    const radius = this._boundingSphere[3];
    renderer.DrawSphere__CenterRadius(Tr2DebugObjectReference.create__Object(this), vec3.transformMat4(DEBUG_POSITION, this.bezierPoint, transform), radius / 60, 8, Wireframe, Tr2DebugColor.create__Uint32(0xbbbbffff));
    renderer.DrawSphere__CenterRadius(Tr2DebugObjectReference.create__Object(this), vec3.transformMat4(DEBUG_POSITION, this.point1, transform), radius / 50, 8, Wireframe, Tr2DebugColor.create__Uint32(0xbbffbbff));
    renderer.DrawSphere__CenterRadius(Tr2DebugObjectReference.create__Object(this), vec3.transformMat4(DEBUG_POSITION, this.point2, transform), radius / 50, 8, Wireframe, Tr2DebugColor.create__Uint32(0xbbffbbff));

    renderer.DrawSphere__CenterRadius(Tr2DebugObjectReference.create__Object(this), vec3.transformMat4(DEBUG_POSITION, this.translation, transform), radius / 60, 8, Wireframe, Tr2DebugColor.create__Uint32(0xbbbbffff));

    const points = this._points;
    for (let i = 0; i < points.length; i++)
    {
      const point = points[i];
      // Carbon (row-vector): TranslationMatrix(point) * m_localTransform * systemLocation.
      mat4.translate(DEBUG_POINT_TRANSFORM, transform, point);
      renderer.DrawSphere__TransformRadius(Tr2DebugObjectReference.create__Object(this), DEBUG_POINT_TRANSFORM, this._boundingSphere[3] / 100, 4, Wireframe, Tr2DebugColor.create__Uint32(0xffffffff));
    }
  }

  /**
   * Rounded segment count, scaled down by how far completeness is from a full
   * sweep when scaleSegmentsByCompleteness is set.
   *
   * @returns {number} The segment count.
   */
  _getSegmentCount()
  {
    const completenessScale = 1 - Math.abs(this.completeness - 1);
    return Math.trunc(this.scaleSegmentsByCompleteness ? (this.segments + 0.5) * completenessScale : this.segments + 0.5);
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
   *
   * @param {object} context The EveUpdateContext.
   * @returns {number} The frame delta time.
   */
  static _getDeltaT(context)
  {
    return context.GetDeltaT();
  }

  /**
   * Returns a newly allocated vector holding the point moved through the given
   * transform.
   *
   * @param {vec3} point The point to transform.
   * @param {mat4} transform The transform.
   * @returns {vec3} A new vector holding the transformed point.
   */
  static _transformPoint(point, transform)
  {
    return vec3.transformMat4(vec3.create(), point, transform);
  }

  /**
   * Carbon EveChildTransform::ComputeLocalTransform (EveChildTransform.cpp:101-104): a static or non-SRT child answers
   * its stored local transform; otherwise the SRT values compose without writing localTransform. EveBezierCurve
   * inherits it unchanged.
   *
   * @implemented
   * @param {Float32Array} out Receives the local transform, which Carbon returns by value.
   * @returns {Float32Array} out.
   * @delegates EveChildTransform#ComputeLocalTransform
   * @carbon
   */
  ComputeLocalTransform(out)
  {
    return EveChildTransform.prototype.ComputeLocalTransform.call(this, out);
  }

  /**
   * Carbon EveChildTransform::RebuildLocalTransform (EveChildTransform.cpp:19-25): recomposes the local transform from
   * the SRT values when useSRT is set. EveBezierCurve inherits it unchanged.
   *
   * @implemented
   * @returns {void}
   * @delegates EveChildTransform#RebuildLocalTransform
   * @carbon
   */
  RebuildLocalTransform()
  {
    return EveChildTransform.prototype.RebuildLocalTransform.call(this);
  }

  /**
   * Carbon EveChildTransform::Setup (EveChildTransform.cpp:27-45): applies the SRT values when useSRT is set.
   * EveBezierCurve inherits it unchanged.
   *
   * @implemented
   * @param {Float32Array|null} scale The scaling, or null to keep it.
   * @param {Float32Array|null} rotation The rotation, or null to keep it.
   * @param {Float32Array|null} translation The translation, or null to keep it.
   * @param {number} lowestLodVisible A `Tr2Lod`.
   * @returns {void}
   * @delegates EveChildTransform#Setup
   * @carbon
   */
  Setup(scale, rotation, translation, lowestLodVisible)
  {
    return EveChildTransform.prototype.Setup.call(this, scale, rotation, translation, lowestLodVisible);
  }

  /**
   * Carbon EveChildTransform::SetupWithStaticRotation (EveChildTransform.cpp:47-51): latches useStaticRotation, then
   * sets up. EveBezierCurve inherits it unchanged.
   *
   * @implemented
   * @param {Float32Array|null} scale The scaling, or null to keep it.
   * @param {Float32Array|null} rotation The rotation, or null to keep it.
   * @param {Float32Array|null} translation The translation, or null to keep it.
   * @param {number} lowestLodVisible A `Tr2Lod`.
   * @returns {void}
   * @delegates EveChildTransform#SetupWithStaticRotation
   * @carbon
   */
  SetupWithStaticRotation(scale, rotation, translation, lowestLodVisible)
  {
    return EveChildTransform.prototype.SetupWithStaticRotation.call(this, scale, rotation, translation, lowestLodVisible);
  }

  /**
   * Carbon EveChildTransform::SetupWithStaticTransform (EveChildTransform.cpp:53-57): latches staticTransform, then
   * sets up. EveBezierCurve inherits it unchanged.
   *
   * @implemented
   * @param {Float32Array|null} scale The scaling, or null to keep it.
   * @param {Float32Array|null} rotation The rotation, or null to keep it.
   * @param {Float32Array|null} translation The translation, or null to keep it.
   * @param {number} lowestLodVisible A `Tr2Lod`.
   * @returns {void}
   * @delegates EveChildTransform#SetupWithStaticTransform
   * @carbon
   */
  SetupWithStaticTransform(scale, rotation, translation, lowestLodVisible)
  {
    return EveChildTransform.prototype.SetupWithStaticTransform.call(this, scale, rotation, translation, lowestLodVisible);
  }

  /**
   * Carbon EveChildTransform::UpdateTransform (EveChildTransform.cpp:59-99): derives the world transform from the
   * parent's for this frame. EveBezierCurve inherits it unchanged.
   *
   * @implemented
   * @param {Float32Array} parentTransform The parent's transform, read only.
   * @returns {void}
   * @delegates EveChildTransform#UpdateTransform
   * @carbon
   */
  UpdateTransform(parentTransform)
  {
    return EveChildTransform.prototype.UpdateTransform.call(this, parentTransform);
  }
}

// EveBezierCurve_Blue.cpp: native exposure.
