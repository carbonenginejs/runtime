import { exposure as be } from "#be";
import { ITr2DebugRenderable } from "../../../blue/interfaces/ITr2DebugRenderable.js";
import { ITr2DebugRenderer2 } from "../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../../blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../../blue/interfaces/Tr2DebugObjectReference.js";
// Source: trinity/trinity/Interior/Tr2InteriorLightSource.h
//   trinity/trinity/Interior/Tr2InteriorLightSource.cpp
import { meta, type } from "#schema";
import { CcpTime, IInitialize, INotify, IsMatch, BlueList } from "#blue";
import { ITr2InteriorLight } from "./ITr2InteriorLight.js";
import { color } from "#math/color";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { mat4 } from "#math/mat4";
import { Tr2KelvinColor } from "../../../trinity/core/lighting/Tr2KelvinColor.js";
import { TriCurveSet } from "../../../trinity/curves/TriCurveSet.js";

/**
 * Authored interior light definition with position, color, falloff, cone, and
 * animation settings.
 */
@be.define({
  name: "Tr2InteriorLightSource",
  // Tr2InteriorLightSource.h:28-31: the C++ base list, in Carbon's order.
  inherit: [ INotify, IInitialize, ITr2InteriorLight, ITr2DebugRenderable ],
  // Tr2InteriorLightSource_Blue.cpp:13-34, in Carbon's order.
  interfaces: [ IInitialize, INotify, ITr2InteriorLight ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "position", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "radius", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "color", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "kelvinColor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "useKelvinColor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "falloff", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "specularIntensity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "coneAlphaOuter", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "coneAlphaInner", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "coneDirection", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "primaryLighting", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "curveSets", be.READ | be.PERSIST ],
    [ be.METHOD, "IsSpotLight", be.WRAP ],
    [ meta.ATTR, "shadowImportance", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
    [ meta.ATTR, "importanceScale", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "importanceBias", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "affectTransparentObjects", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
    [ meta.ATTR, "shadowResolution", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
    [ meta.ATTR, "shadowCasterTypes", meta.READWRITE | meta.PERSIST | meta.NOTIFY ]
  ]
})
export class Tr2InteriorLightSource extends INotify
{
  /**
   * Native public m_viewProjection (h:83, cpp:40), already packed by the scene.
   *
   * @carbon
   */
  @type.mat4
  viewProjection = mat4.create(); // alloc: retained native spotlight transform

  /** PopulateLightData's AsRGB result. */
  static _kelvinScratch = vec4.create();

  /** RenderDebugInfo's cone focal point. */
  static scratch = { vec3_0: vec3.create() };


  /** m_coneDirection (Vector3) [READWRITE, PERSIST, NOTIFY] */


  @type.vec3
  coneDirection = vec3.fromValues(0, -1, 0);

  /** m_coneAlphaInner (float) [READWRITE, PERSIST, NOTIFY] */


  @type.float32
  coneAlphaInner = 180;

  /** m_coneAlphaOuter (float) [READWRITE, PERSIST, NOTIFY] */


  @type.float32
  coneAlphaOuter = 180;

  /** m_specularIntensity (float) [READWRITE, PERSIST] */
  @type.float32
  specularIntensity = 1;

  /** m_curveSets (PTriCurveSetVector) [READ, PERSIST] */
  @type.list("TriCurveSet")
  curveSets = new BlueList();

  /** m_primaryLighting (bool) [READWRITE, PERSIST, NOTIFY] */


  @type.boolean
  primaryLighting = true;

  /** m_falloff (float) [READWRITE, PERSIST] */
  @type.float32
  falloff = 1;

  /**
   * m_kelvinColor (Tr2KelvinColorPtr) [READWRITE, PERSIST]
   *
   * A pointer member, but the Carbon constructor CreateInstance()s it
   * (cpp:42), so the record exists with the light.
   */
  @type.object.ref("Tr2KelvinColor")
  kelvinColor = new Tr2KelvinColor();

  /** m_radius (float) [READWRITE, PERSIST, NOTIFY] */


  @type.float32
  radius = 1;

  /** m_position (Vector3) [READWRITE, PERSIST, NOTIFY] */


  @type.vec3
  position = vec3.create();

  /** m_color (Color) [READWRITE, PERSIST] */
  @type.color
  color = vec4.fromValues(1, 1, 1, 1);

  // Retired from Carbon, so these rows are ours, not its exposure block. Old interior
  // records still write them (trinity a8dffa1a, Interior/Tr2InteriorLightSource_Blue.cpp).

  /** m_shadowImportance (float), retired: read from old records, nothing uses it. */
  @type.float32
  shadowImportance = 1;

  /** m_importanceScale (float), retired: retained for the Incarna importance queries. */
  @type.float32
  importanceScale = 1;

  /** m_importanceBias (float), retired: retained for the Incarna importance queries. */
  @type.float32
  importanceBias = 0;

  /** m_affectTransparentObjects (bool), retired: read from old records, nothing uses it. */
  @type.boolean
  affectTransparentObjects = true;

  /** m_shadowResolution (unsigned int), retired: read from old records, nothing uses it. */
  @type.uint32
  shadowResolution = 256;

  /** m_shadowCasterTypes (enum), retired: read from old records, nothing uses it. ST_ALL (ITr2Interior.h:169 at a8dffa1a). */
  @type.int32
  shadowCasterTypes = 3;

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /** m_useKelvinColor (bool) [READWRITE, PERSIST] */
  @type.boolean
  useKelvinColor = false;

  /**
   * The minimum of m_worldBoundingBox, which is protected and not Blue-exposed, so instance state rather than a schema
   * field (class-shape rules); the constructor's unit box starts it at (-1, -1, -1) (cpp:37).
   */
  _boundsMin = vec3.fromValues(-1, -1, -1);

  /** The maximum of m_worldBoundingBox; the constructor's unit box starts it at (1, 1, 1) (cpp:37). */
  _boundsMax = vec3.fromValues(1, 1, 1);

  /**
   * Retained view of m_worldBoundingBox's two existing vectors; it owns no second bounds storage.
   * Carbon (Incarna, trinity 24d033fa~1): Utilities/BoundingBox.h:11-28.
   * @adapted A min/max pair replaces AxisAlignedBoundingBox while preserving the returned reference and vector identities.
   * @type {{ min: vec3, max: vec3 }}
   */
  _worldBoundingBox = { min: this._boundsMin, max: this._boundsMax };

  /**
   * Carbon (Incarna, trinity 24d033fa~1): Tr2InteriorLightSource::GetBoundingBox (Interior/Tr2InteriorLightSource.cpp:214-217).
   * Current Carbon dropped it; nothing calls it now.
   * @adapted Returns a retained min/max view of the existing arrays instead of the native AxisAlignedBoundingBox reference.
   * @returns {{ min: vec3, max: vec3 }} The live world box.
   * @carbon
   */
  GetBoundingBox()
  {
    return this._worldBoundingBox;
  }

  /**
   * Carbon (Incarna, trinity 24d033fa~1): GetImportanceScale (Interior/Tr2InteriorLightSource.h:78).
   * Current Carbon dropped it; nothing calls it now.
   * @implemented
   * @returns {number} The authored importance scale.
   * @carbon
   */
  GetImportanceScale()
  {
    return this.importanceScale;
  }

  /**
   * Carbon (Incarna, trinity 24d033fa~1): GetImportanceBias (Interior/Tr2InteriorLightSource.h:80).
   * Current Carbon dropped it; nothing calls it now.
   * @implemented
   * @returns {number} The authored importance bias.
   * @carbon
   */
  GetImportanceBias()
  {
    return this.importanceBias;
  }

  /**
   * Carbon (Incarna, trinity 24d033fa~1): GetCurrentViewImportance (Interior/Tr2InteriorLightSource.cpp:276-287).
   * Current Carbon dropped it; nothing calls it now. The donor does not guard a coincident viewer or clamp radius.
   * @adapted Uses vec3.squaredDistance and JavaScript number intermediates instead of a temporary float32 Vector3.
   * @param {vec3} viewerPos The world-space viewer position.
   * @returns {number} Radius squared over squared distance, scaled and biased.
   * @carbon
   */
  GetCurrentViewImportance(viewerPos)
  {
    const distToViewer = vec3.squaredDistance(viewerPos, this.position);
    const res = this.radius * this.radius / distToViewer;
    return res * this.importanceScale + this.importanceBias;
  }

  /**
   * Carbon (Incarna, trinity 24d033fa~1): RebuildCachedData (Interior/Tr2InteriorLightSource.cpp:134-136).
   * Current Carbon dropped it; nothing calls it now. No resource registration is introduced here.
   * @implemented
   * @param {BlueAsyncRes} resource The unused native argument.
   * @returns {void}
   * @carbon
   */
  RebuildCachedData(resource)
  {
  }

  /**
   * Carbon (Incarna, trinity 24d033fa~1): ReleaseCachedData (Interior/Tr2InteriorLightSource.h:63).
   * Current Carbon dropped it; nothing calls it now. No resource registration is introduced here.
   * @implemented
   * @param {BlueAsyncRes} resource The unused native argument.
   * @returns {void}
   * @carbon
   */
  ReleaseCachedData(resource)
  {
  }

  /**
   * Carbon (Incarna, trinity 24d033fa~1): ReleaseResources (Interior/Tr2InteriorLightSource.cpp:143-145).
   * Current Carbon dropped it; nothing calls it now. No resource registration is introduced here.
   * @implemented
   * @param {number} storage The unused native argument.
   * @returns {void}
   * @carbon
   */
  ReleaseResources(storage)
  {
  }

  /**
   * Carbon (Incarna, trinity 24d033fa~1): OnPrepareResources (Interior/Tr2InteriorLightSource.cpp:152-155).
   * Current Carbon dropped it; nothing calls it now. No resource registration is introduced here.
   * @implemented
   * @private
   * @returns {boolean}
   * @carbon
   */
  _OnPrepareResources()
  {
    return true;
  }

  /**
   * Carbon (Incarna, trinity 24d033fa~1): RemoveFromScene (Interior/Tr2InteriorLightSource.cpp:296-298).
   * Current Carbon dropped it; nothing calls it now. No resource registration is introduced here.
   * @implemented
   * @returns {void}
   * @carbon
   */
  RemoveFromScene()
  {
  }

  /**
   * Carbon (Incarna, trinity 24d033fa~1): IsDirty (Interior/Tr2InteriorLightSource.h:87).
   * Current Carbon dropped it; nothing calls it now.
   * @notImplemented Native dirty state must be maintained by the existing OnModified path.
   * @returns {boolean}
   * @throws {Error} Until the named native integration is ported.
   * @carbon
   */
  IsDirty()
  {
    throw new Error("Tr2InteriorLightSource.IsDirty is not implemented: Native dirty state must be maintained by the existing OnModified path.");
  }

  /**
   * Carbon (Incarna, trinity 24d033fa~1): SetDirtyFlag (Interior/Tr2InteriorLightSource.h:89).
   * Current Carbon dropped it; nothing calls it now.
   * @notImplemented Native dirty state must be maintained by the existing OnModified path.
   * @param {boolean} isDirty The donor argument.
   * @returns {void}
   * @throws {Error} Until the named native integration is ported.
   * @carbon
   */
  SetDirtyFlag(isDirty)
  {
    throw new Error("Tr2InteriorLightSource.SetDirtyFlag is not implemented: Native dirty state must be maintained by the existing OnModified path.");
  }

  /**
   * Carbon (Incarna, trinity 24d033fa~1): AddToScene (Interior/Tr2InteriorLightSource.cpp:289-293).
   * Current Carbon dropped it; nothing calls it now.
   * @notImplemented Native dirty state must be maintained by the existing OnModified path.
   * @returns {void}
   * @throws {Error} Until the named native integration is ported.
   * @carbon
   */
  AddToScene()
  {
    throw new Error("Tr2InteriorLightSource.AddToScene is not implemented: Native dirty state must be maintained by the existing OnModified path.");
  }

  /**
   * Carbon (Incarna, trinity 24d033fa~1): TestCellIntersectionAndAdd (Interior/Tr2InteriorLightSource.cpp:230-264).
   * Current Carbon dropped it; nothing calls it now.
   * @notImplemented The native spotlight volume and existing cell sphere/OBB intersection methods are not implemented.
   * @param {Tr2InteriorCell} cell The donor argument.
   * @returns {boolean}
   * @throws {Error} Until the named native integration is ported.
   * @carbon
   */
  TestCellIntersectionAndAdd(cell)
  {
    throw new Error("Tr2InteriorLightSource.TestCellIntersectionAndAdd is not implemented: The native spotlight volume and existing cell sphere/OBB intersection methods are not implemented.");
  }

  /**
   * Carbon method IsSpotLight (MAP_METHOD_AND_WRAP, h:90-93).
   *
   * @implemented
   * @returns {boolean} True when the outer cone angle is under 89 degrees.
   */
  IsSpotLight()
  {
    return this.coneAlphaOuter < 89;
  }

  /**
   * Carbon: Tr2InteriorLightSource::GetDebugOptions (Tr2InteriorLightSource.cpp:164-167):
   * offers the "Lights" toggle.
   *
   * @implemented
   * @param {Set<string>} options The caller-owned option set.
   * @carbon
   */
  GetDebugOptions(options)
  {
    options.add("Lights");
  }

  /**
   * Carbon: Tr2InteriorLightSource::RenderDebugInfo (Tr2InteriorLightSource.cpp:169-185):
   * with "Lights" on, a small wireframe sphere at the light, then its cone (a spot
   * light) or its range sphere.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer The renderer to draw with.
   * @carbon
   */
  RenderDebugInfo(renderer)
  {
    if (!renderer.HasOption(this, "Lights"))
    {
      return;
    }

    const owner = Tr2DebugObjectReference.create__Object(this);
    renderer.DrawSphere__CenterRadius(owner, this.position, 0.05, 10, ITr2DebugRenderer2.Effect.Wireframe, Tr2DebugColor.create__Uint32(0xff333333));
    if (this.IsSpotLight())
    {
      const { vec3_0 } = Tr2InteriorLightSource.scratch;
      const coneRadius = this.radius * Math.tan(this.coneAlphaOuter * Math.PI / 180);
      const focal = vec3.scaleAndAdd(vec3_0, this.position, vec3.normalize(vec3_0, this.coneDirection), this.radius);
      renderer.DrawCone__BaseFocal(owner, focal, this.position, coneRadius, 8, ITr2DebugRenderer2.Effect.Wireframe, Tr2DebugColor.create__Uint32(0xff444444));
    }
    else
    {
      renderer.DrawSphere__CenterRadius(owner, this.position, this.radius, 12, ITr2DebugRenderer2.Effect.Wireframe, Tr2DebugColor.create__Uint32(0xff444444));
    }
  }

  /**
   * Carbon Initialize (cpp:59-63): derive the world box from position ± radius.
   *
   * @implemented
   * @returns {boolean} Always true.
   * @carbon
   */
  Initialize()
  {
    this._RebuildWorldBoundingBox();
    return true;
  }

  /**
   * Carbon OnModified (cpp:77-92): a change to position, radius,
   * coneAlphaOuter or coneDirection rebuilds the world bounding box. Carbon's
   * two branches run the same rebuild.
   *
   * @param {string|null} [value=null] The modified member, by exposed name.
   * @returns {boolean} Always true.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   */
  _OnNotifyMember(value = null)
  {
    if (IsMatch(value, "position") || IsMatch(value, "radius")
      || IsMatch(value, "coneAlphaOuter") || IsMatch(value, "coneDirection"))
    {
      this._RebuildWorldBoundingBox();
    }
    return true;
  }

  /**
   * Carbon PopulateLightData (cpp:100-138), literal: raw radius clamps at
   * zero (a NEGATIVE authored radius means "box light in forward rendering"
   * - the comment is load-bearing), colour comes from the kelvin record or
   * the rgb field and is gamma-2.2 linearized, both shadow influences zero,
   * the inner angle clamps to outer - 1 BEFORE the spotlight test, a
   * non-spot forces BOTH angles to 360 (discarding that clamp), and the
   * cone direction normalizes into the record.
   *
   * @implemented
   * @param {object} lightData Tr2InteriorPerObjectLightData-shaped record.
   * @returns {object} lightData
   * @carbon
   */
  PopulateLightData(lightData)
  {
    const f32 = Math.fround;

    vec3.copy(lightData.position, this.position);
    lightData.radius = Math.max(this.radius, 0);

    if (this.useKelvinColor && this.kelvinColor)
    {
      // The field holds the record Carbon CreateInstance()s (cpp:42). Carbon
      // has no null test here (cpp:105-107); this one only sends a read that
      // wrote null into the pointer to the rgb field.
      // Carbon cpp:107-108: Color k = AsRGB(); color = Vector3( k.r, k.g, k.b ).
      const k = this.kelvinColor.AsRGB(Tr2InteriorLightSource._kelvinScratch);
      vec3.set(lightData.color, k[0], k[1], k[2]);
    }
    else
    {
      vec3.set(lightData.color, this.color[0], this.color[1], this.color[2]);
    }
    color.gammaToLinear(lightData.color, lightData.color);

    lightData.pointLightFalloff = this.falloff;
    lightData.shadow0Influence = 0;
    lightData.shadow1Influence = 0;

    let innerAngle = this.coneAlphaInner;
    let outerAngle = this.coneAlphaOuter;
    if (innerAngle + 1 > outerAngle)
    {
      innerAngle = outerAngle - 1;
    }
    if (!this.IsSpotLight())
    {
      outerAngle = innerAngle = 360;
    }

    lightData.coneCosAlphaOuter = f32(Math.cos(f32(outerAngle * (Math.PI / 180))));
    lightData.coneCosAlphaInner = f32(Math.cos(f32(innerAngle * (Math.PI / 180))));
    vec3.normalize(lightData.spotDirection, this.coneDirection);
    return lightData;
  }

  /**
   * Carbon Update (cpp:146-152): forward the time, in seconds (TimeAsDouble), to every curve set.
   *
   * @implemented
   * @param {number} time Blue ticks, as Tr2InteriorScene.Update passes its simulation time.
   * @returns {void}
   * @carbon
   */
  Update(time)
  {
    const seconds = CcpTime.timeAsDouble(time);
    for (let i = 0; i < this.curveSets.length; i++)
    {
      this.curveSets[i].Update(seconds);
    }
  }

  /**
   * Carbon IsInFrustum (cpp:154-162): a non-primary light is never in
   * frustum; otherwise the out matrix becomes the light's translation and
   * the world box answers.
   *
   * @implemented
   * @param {object} frustum TriFrustum-shaped culler.
   * @param {Float32Array} [outObjectToWorld] Receives the translation matrix.
   * @returns {boolean}
   * @carbon
   */
  IsInFrustum(frustum, outObjectToWorld = null)
  {
    if (!this.primaryLighting) return false;
    if (outObjectToWorld) mat4.fromTranslation(outObjectToWorld, this.position);
    return frustum.IsBoxVisible__BoundsMinMax(this._boundsMin, this._boundsMax);
  }

  /**
   * cpp:61 / cpp:81-91: the axis-aligned box at position ± radius, raw radius. Writes the world bounding box
   * corners `_boundsMin` and `_boundsMax`.
   * @returns {void}
   */
  _RebuildWorldBoundingBox()
  {
    const r = this.radius;
    vec3.set(this._boundsMin, this.position[0] - r, this.position[1] - r, this.position[2] - r);
    vec3.set(this._boundsMax, this.position[0] + r, this.position[1] + r, this.position[2] + r);
  }

}

