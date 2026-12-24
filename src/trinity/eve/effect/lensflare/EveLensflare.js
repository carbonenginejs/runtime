import { BeClasses } from "#exposure/registry";
// Source: trinity/trinity/Eve/EveLensflare.h
// Source: trinity/trinity/Eve/EveLensflare.cpp
import { exposure as be } from "#be";
// Hand-maintained after promotion from generated schema intake.
import { type } from "#schema";
import { BlueList, IInitialize, IListNotify } from "#blue";
import { BLUELISTEVENT } from "#consts/blue";
import { ITr2Controller } from "../../../controllers/ITr2Controller/ITr2Controller.js";
import { ITr2ControllerOwner } from "../../../controllers/ITr2ControllerOwner.js";
import { UnlinkReason } from "../../../controllers/enums.js";
import { ITr2CurveSetOwner } from "../../../curves/ITr2CurveSetOwner.js";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { ITr2Renderable } from "../../../core/ITr2Renderable.js";
import { Tr2VariableStore } from "../../../core/variable/Tr2VariableStore.js";
import { Tr2OcclusionBuffer } from "./Tr2OcclusionBuffer.js";
import { TriVariableContentType } from "../../../generated/trinityCore/enums.js";
import { Tr2Renderer } from "../../../core/Tr2Renderer.js";
import { EveOccluder } from "./EveOccluder.js";
import { EveTransform } from "../../spaceObject/EveTransform.js";
import { ITr2ValueBinding } from "../../../curves/ITr2ValueBinding.js";
import { ITriFunction } from "../../../../blue/interfaces/ITriFunction.js";
import { TriCurveSet } from "../../../curves/TriCurveSet.js";

/** Scratch for PrepareRender's negated vectors. */
const prepareScratch = vec3.create();

/** The float whose bits are `value`: Carbon's `*reinterpret_cast<float*>( &offset )` (cpp:170). */
const bitsAsFloat = value => new Float32Array(new Uint32Array([ value >>> 0 ]).buffer)[0];

/** Represents a lens-flare graph with CPU-side visibility and controller state. */
@be.define({
  notOwned: [
    "translationCurve"
  ],
  name: "EveLensflare",
  boundaries: [
    "controllers"
  ],
  // EveLensflare.h:39-43: the C++ base list, in Carbon's order.
  inherit: [ ITr2Renderable, ITr2CurveSetOwner, ITr2ControllerOwner, IInitialize, IListNotify ],
  // EveLensflare_Blue.cpp:10-73, in Carbon's order.
  interfaces: [ ITr2ControllerOwner, ITr2CurveSetOwner, IInitialize ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "display", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "update", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "cameraFactor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "mesh", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "position", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "translationCurve", be.READWRITE ],
    [ be.ATTR, "flares", be.READ | be.PERSIST ],
    [ be.ATTR, "occluders", be.READ | be.PERSIST ],
    [ be.ATTR, "backgroundOccluders", be.READ | be.PERSIST ],
    [ be.ATTR, "distanceToEdgeCurves", be.READ | be.PERSIST ],
    [ be.ATTR, "distanceToCenterCurves", be.READ | be.PERSIST ],
    [ be.ATTR, "radialAngleCurves", be.READ | be.PERSIST ],
    [ be.ATTR, "xDistanceToCenter", be.READ | be.PERSIST ],
    [ be.ATTR, "yDistanceToCenter", be.READ | be.PERSIST ],
    [ be.ATTR, "bindings", be.READ | be.PERSIST ],
    [ be.ATTR, "curveSets", be.READ | be.PERSIST ],
    [ be.ATTR, "controllers", be.READ | be.PERSIST ],
    [ be.METHOD, "SetControllerVariable", be.WRAP ],
    [ be.METHOD, "StartControllers", be.WRAP ]
  ]
})
export class EveLensflare extends ITr2Renderable
{

  /** @carbon */
  _controllerVariables = new Map();

  /**
   * Subscribes to controller list changes (EveLensflare.cpp:75).
   * Registers this lensflare as the notify target of its controller list.
   */
  constructor()
  {
    super();
    this.controllers.SetNotify(this);
  }

  /**
   * Links loaded controllers once (EveLensflare.cpp:78-88).
   *
   * @implemented
   * @carbon
   * @returns {boolean} Always true.
   */
  Initialize()
  {
    for (let i = 0; i < this.controllers.length; i++)
    {
      const controller = this.controllers[i];
      if (!controller.IsLinked()) controller.Link(this);
    }
    return true;
  }

  /**
   * Native controller insertion, removal and unload (cpp:91-122).
   *
   * @implemented
   * @carbon
   * @param {number} event The list event, a BLUELISTEVENT value with its flags.
   * @param {number} [_key=0] The index of the changed entry; unused.
   * @param {number} [_key2=0] The second index of a swap or move; unused.
   * @param {*} [value=null] The inserted or removed entry, linked or unlinked when it is a controller.
   * @param {BlueList|null} [list=null] The list that changed; only the controller list is handled.
   */
  OnListModified(event, _key = 0, _key2 = 0, value = null, list = null)
  {
    if (list !== this.controllers || (event & BLUELISTEVENT.BELIST_LOADING) !== 0) return;
    switch (event & BLUELISTEVENT.BELIST_EVENTMASK)
    {
      case BLUELISTEVENT.BELIST_INSERTED:
      {
        const controller = BeClasses.DynamicCast(value, ITr2Controller);
        if (controller)
        {
          controller.Link(this);
          for (const [name, variable] of this._controllerVariables) controller.SetVariable(name, variable);
        }
        break;
      }
      case BLUELISTEVENT.BELIST_REMOVED:
      {
        const controller = BeClasses.DynamicCast(value, ITr2Controller);
        if (controller) controller.Unlink();
        break;
      }
      case BLUELISTEVENT.BELIST_UNLOADSTART:
        for (let i = 0; i < this.controllers.length; i++)
        {
          const controller = this.controllers[i];
          controller.Unlink();
        }
        break;
      default:
        break;
    }
  }

  /**
   * Plays all matching curve sets, with an optional named range (cpp:414-431).
   *
   * @implemented
   * @carbon
   * @param {string} name The curve set name to match.
   * @param {string} [rangeName=""] The named time range to play; empty plays the whole curve set.
   */
  PlayCurveSet(name, rangeName = "")
  {
    for (let i = 0; i < this.curveSets.length; i++)
    {
      const curveSet = this.curveSets[i];
      if (curveSet.GetName() !== name) continue;
      if (rangeName === "")
      {
        curveSet.ResetTimeRange();
        curveSet.Play();
      }
      else curveSet.PlayTimeRange(rangeName);
    }
  }

  /**
   * Stops all matching curve sets (cpp:433-442).
   *
   * @implemented
   * @carbon
   * @param {string} name The curve set name to match.
   */
  StopCurveSet(name)
  {
    for (let i = 0; i < this.curveSets.length; i++)
    {
      const curveSet = this.curveSets[i];
      if (curveSet.GetName() === name) curveSet.Stop();
    }
  }

  /**
   * Supplies the same time to both native clock inputs (cpp:444-453).
   *
   * @implemented
   * @carbon
   * @param {string} name The curve set name to match.
   * @param {number} time The time given as both the real time and the simulation time.
   */
  UpdateCurveSet(name, time)
  {
    for (let i = 0; i < this.curveSets.length; i++)
    {
      const curveSet = this.curveSets[i];
      if (curveSet.GetName() === name) curveSet.Update__RealTimeSimTime(time, time);
    }
  }

  /**
   * Longest duration among matching curve sets (cpp:455-466).
   *
   * @implemented
   * @carbon
   * @param {string} name The curve set name to match.
   * @returns {number} The longest duration, or 0 when nothing matches.
   */
  GetCurveSetDuration(name)
  {
    let duration = 0;
    for (let i = 0; i < this.curveSets.length; i++)
    {
      const curveSet = this.curveSets[i];
      if (curveSet.GetName() === name) duration = Math.max(duration, curveSet.GetMaxCurveDuration());
    }
    return duration;
  }

  /**
   * Longest named-range duration among matching curve sets (cpp:468-479).
   *
   * @implemented
   * @carbon
   * @param {string} name The curve set name to match.
   * @param {string} rangeName The named time range to measure.
   * @returns {number} The longest range duration, or 0 when nothing matches.
   */
  GetRangeDuration(name, rangeName)
  {
    let duration = 0;
    for (let i = 0; i < this.curveSets.length; i++)
    {
      const curveSet = this.curveSets[i];
      if (curveSet.GetName() === name) duration = Math.max(duration, curveSet.GetRangeDuration(rangeName));
    }
    return duration;
  }

  /** m_translationCurve (ITriVectorFunctionPtr) [READWRITE] */
  @type.object.ref("ITriVectorFunction")
  translationCurve = null;

  /** m_mesh (Tr2MeshPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2Mesh")
  mesh = null;

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /** m_backgroundOccluders (PEveOccluderVector) [READ, PERSIST] */
  @type.list("EveOccluder")
  backgroundOccluders = new BlueList();

  /** m_occluders (PEveOccluderVector) [READ, PERSIST] */
  @type.list("EveOccluder")
  occluders = new BlueList();

  /** m_curveSets (PTriCurveSetVector) [READ, PERSIST] */
  @type.list("TriCurveSet")
  curveSets = new BlueList();

  /** m_distanceToEdgeCurves (PITriFunctionVector) [READ, PERSIST] */
  @type.list("ITriFunction")
  distanceToEdgeCurves = new BlueList();

  /** m_distanceToCenterCurves (PITriFunctionVector) [READ, PERSIST] */
  @type.list("ITriFunction")
  distanceToCenterCurves = new BlueList();

  /** m_radialAngleCurves (PITriFunctionVector) [READ, PERSIST] */
  @type.list("ITriFunction")
  radialAngleCurves = new BlueList();

  /** m_xDistanceToCenter (PITriFunctionVector) [READ, PERSIST] */
  @type.list("ITriFunction")
  xDistanceToCenter = new BlueList();

  /** m_yDistanceToCenter (PITriFunctionVector) [READ, PERSIST] */
  @type.list("ITriFunction")
  yDistanceToCenter = new BlueList();

  /** m_controllers (PITr2ControllerVector) [READ, PERSIST] */
  @type.list("ITr2Controller")
  controllers = new BlueList();

  /** m_bindings (PITr2ValueBindingVector) [READ, PERSIST] */
  @type.list("ITr2ValueBinding")
  bindings = new BlueList();

  /** m_cameraFactor (float) [READWRITE, PERSIST] */
  @type.float32
  cameraFactor = 20;

  /** m_position (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  position = vec3.create();

  /** m_flares (PEveTransformVector) [READ, PERSIST] */
  @type.list("EveTransform")
  flares = new BlueList();

  /** m_update (bool) [READWRITE, PERSIST] */
  @type.boolean
  update = true;

  /** m_display (bool) [READWRITE, PERSIST] */
  @type.boolean
  display = true;

  /** m_isVisible (EveLensflare.h:95; ctor false, cpp:68) - runtime state,
   *
   * @carbon
   * not persisted. */
  isVisible = false;

  /** m_direction (EveLensflare.h:106) - zero until PrepareRender stamps
   * Normalize(-position); the first-frame zero direction dots to 0, which
   *
   * @carbon
   * counts as VISIBLE (the >= comparison) - deliberate Carbon behavior. */
  direction = vec3.create();

  /** m_sunSize (EveLensflare.h:107; ctor 0, cpp:71) - computed by Carbon's
   * Update from the distance-to-center falloff (cpp:161-165); PrepareRender
   *
   * @carbon
   * consumes it but does not produce it. Runtime state, not persisted. */
  sunSize = 0;

  /** m_occlusionOffset / m_backgroundOcclusionOffset (EveLensflare.h:140-141) -
   * Tr2OcclusionBuffer slots this lensflare allocates on its first occlusion
   * query (RunOcclusionQueries, cpp:330-337). null until then; Carbon's null
   *
   * @carbon
   * case uploads 0. */
  occlusionOffset = null;

  /** @carbon */
  backgroundOcclusionOffset = null;

  /**
   * m_directionVar: the global "LensflareFxDirectionScale" (cpp:72).
   *
   * @carbon
   */
  _directionVar = Tr2VariableStore.globalStore().RegisterVariableInternal("LensflareFxDirectionScale", TriVariableContentType.TRIVARIABLE_FLOAT4, [ 0, 0, 0, 1 ]);

  /**
   * m_occScaleVar: the global "LensflareFxOccScale" (cpp:73), (1, 0, 0, 0)
   * until the first Update. x and y carry the foreground and background slot
   * bases as float BITS; the god rays read FlareOcclusionBuffer at y.
   *
   * @carbon
   */
  _occScaleVar = Tr2VariableStore.globalStore().RegisterVariableInternal("LensflareFxOccScale", TriVariableContentType.TRIVARIABLE_FLOAT4, [ 1, 0, 0, 0 ]);

  /** m_transform (EveLensflare.h:102; ctor identity, cpp:74) - stamped by
   *
   * @carbon
   * PrepareRender, forwarded to the flare children as their parent. */
  transform = mat4.create();

  /**
   * Carbon EveLensflare::Update (EveLensflare.cpp:145-182): position from the
   * translation curve, the sun-size curve of very old magic numbers
   * (1.5 / ln(d_AU + 2.71), 0.1495978707e12 metres per AU; no curve means
   * sunSize 1, not the constructed 0), then curve sets and controllers.
   * Then Carbon's occlusion upload (cpp:168-171): the slot bases bit-cast into
   * the global LensflareFxOccScale. It is not a duplicate of the per-object
   * indices GetPerObjectData ships: the flare mesh reads those, but the god
   * rays read this GLOBAL, and until 2026-09-26 it was never written. The curve is
   * called out-last (Update(simTime, position)) per the org convention -
   * Carbon's is out-first.
   *
   * @implemented
   * @carbon
   * @param {number} realTime The real time handed to the curve sets.
   * @param {number} simTime The simulation time, in Blue ticks, that samples the translation curve and is handed to the curve sets.
   */
  Update(realTime, simTime)
  {
    if (!this.update) return;

    if (this.translationCurve)
    {
      this.translationCurve.Update__Ticks(simTime, this.position);
      const distanceToCenter = vec3.length(this.position) / 0.1495978707e12;
      this.sunSize = 1.5 / Math.log(distanceToCenter + 2.71);
    }
    else
    {
      this.sunSize = 1;
    }

    this._occScaleVar.SetValue([
      bitsAsFloat(this.occlusionOffset ?? 0),
      bitsAsFloat(this.backgroundOcclusionOffset ?? 0),
      0,
      0
    ]);

    for (let i = 0; i < this.curveSets.length; i++)
    {
      const curveSet = this.curveSets[i];
      curveSet.Update__RealTimeSimTime(realTime, simTime);
    }
    for (let j = 0; j < this.controllers.length; j++)
    {
      const controller = this.controllers[j];
      controller.Update(0.5);
    }
  }

  /**
   * Carbon EveLensflare::UpdateVisibility (EveLensflare.cpp:298-311): the
   * viewDir dot test - visible iff dot(frustum.viewDir, direction) >= 0
   * (a sun exactly perpendicular to the view IS visible), then every flare
   * child updates its visibility under this lensflare's transform. NO display
   * gate (the display || isVisible gate lives in GetRenderables, cpp:281).
   * ONE-FRAME LATENCY is contract: within a Carbon frame this runs before
   * PrepareRender, so the dot uses the PREVIOUS frame's direction and
   * forwards the previous frame's transform - do not "fix" the order. Scene
   * call site: EveSpaceScene.cpp:1462-1466 (sequential, single-lensflare).
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext Supplies the frustum and is passed on to every flare.
   */
  UpdateVisibility(updateContext)
  {
    this.isVisible = false;
    const frustum = updateContext.GetFrustum();
    const viewDotDir = vec3.dot(frustum.viewDir, this.direction);
    this.isVisible = viewDotDir >= 0;
    for (let i = 0; i < this.flares.length; i++)
    {
      const flare = this.flares[i];
      flare.UpdateVisibility(updateContext, this.transform);
    }
  }

  /**
   * Carbon RunOcclusionQueries (cpp:323-347): allocates this lensflare's
   * foreground and background slots on first call - a new slot is Cleared to
   * visibility 1.0 - then runs each foreground occluder's query into its
   * counters, with fog weight 1.
   *
   * @implemented
   * @param {Tr2RenderContext} renderContext The frame's context.
   * @param {EveUpdateContext} updateContext The occluders' context.
   * @returns {void}
   * @carbon
   */
  RunOcclusionQueries(renderContext, updateContext)
  {
    if (!this.display) return;

    const occlusionBuffer = Tr2OcclusionBuffer.getInstance();
    if (this.occlusionOffset === null) this.occlusionOffset = occlusionBuffer.AllocateOffset();
    if (this.backgroundOcclusionOffset === null) this.backgroundOcclusionOffset = occlusionBuffer.AllocateOffset();

    let index = 0;
    for (let i = 0; i < this.occluders.length; i++)
    {
      const occluder = this.occluders[i];
      occluder.RunQuery(renderContext, updateContext, this.transform, Tr2OcclusionBuffer.getOccluderOffset(this.occlusionOffset, index++), 1);
    }
  }

  /**
   * Carbon RunBackgroundOcclusionQueries (cpp:359-379): the background slot,
   * then the background occluders. Carbon calls it from the background pass,
   * only for scenes with planets (EveSpaceScene.cpp:2153-2170). Fog weight 0.
   *
   * @implemented
   * @param {Tr2RenderContext} renderContext The frame's context.
   * @param {EveUpdateContext} updateContext The occluders' context.
   * @returns {void}
   * @carbon
   */
  RunBackgroundOcclusionQueries(renderContext, updateContext)
  {
    if (!this.display) return;

    if (this.backgroundOcclusionOffset === null)
    {
      this.backgroundOcclusionOffset = Tr2OcclusionBuffer.getInstance().AllocateOffset();
    }

    let index = 0;
    for (let i = 0; i < this.backgroundOccluders.length; i++)
    {
      const occluder = this.backgroundOccluders[i];
      occluder.RunQuery(renderContext, updateContext, this.transform, Tr2OcclusionBuffer.getOccluderOffset(this.backgroundOcclusionOffset, index++), 0);
    }
  }

  /**
   * Carbon method SetControllerVariable (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   * @param {string} name The controller variable name.
   * @param {number} value The value stored and handed to every controller.
   */
  SetControllerVariable(name, value)
  {
    const key = String(name);
    const next = Number(value);
    this._controllerVariables.set(key, next);
    for (let i = 0; i < this.controllers.length; i++)
    {
      const controller = this.controllers[i];
      controller.SetVariable(key, next);
    }
  }

  /**
   * Carbon EveLensflare::HandleControllerEvent (cpp:497-503).
   *
   * MISSING UNTIL 2026-09-05. Carbon declares it beside SetControllerVariable
   * and StartControllers, both of which were ported; this one was not, and the
   * hedge at every call site meant a lens flare silently ignored every
   * controller event rather than failing.
   *
   * @implemented
   * @carbon
   * @param {string} name The event name handed to every controller.
   */
  HandleControllerEvent(name)
  {
    const key = String(name);
    for (let i = 0; i < this.controllers.length; i++)
    {
      const controller = this.controllers[i];
      controller.HandleEvent(key);
    }
  }

  /**
   * Carbon method StartControllers (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   */
  StartControllers()
  {
    for (let i = 0; i < this.controllers.length; i++)
    {
      const controller = this.controllers[i];
      controller.Start();
    }
  }

  /**
   * Carbon PrepareRender (cpp:192-266): the per-frame placement that needs
   * this frame's frustum. The direction to the sun (from the camera when the
   * flare has no position), a transform that turns the flare geometry toward
   * it and parks it `cameraFactor` in front of the camera, the
   * LensflareFxDirectionScale global, and the sun's screen position driving
   * the edge, centre, angle and x/y curves before the bindings copy.
   *
   * Carbon's row-vector `Transform( v, M )` over a row-major matrix is
   * gl-matrix `transformMat4` over the same bytes. The view is the
   * Tr2Renderer::GetViewTransform static (cpp:229).
   *
   * @implemented
   * @param {TriFrustum} frustum This frame's frustum.
   * @returns {void}
   * @carbon
   */
  PrepareRender(frustum)
  {
    if (!this.display) return;

    if (vec3.squaredLength(this.position) === 0) vec3.normalize(this.direction, vec3.negate(prepareScratch, frustum.viewPos));
    else vec3.normalize(this.direction, vec3.negate(prepareScratch, this.position));

    const cameraSpacePos = vec3.scaleAndAdd(vec3.create(), frustum.viewPos, frustum.viewDir, -this.cameraFactor);

    mat4.arcFromForward(this.transform, vec3.negate(prepareScratch, this.direction));
    this.transform[12] = cameraSpacePos[0];
    this.transform[13] = cameraSpacePos[1];
    this.transform[14] = cameraSpacePos[2];
    this.transform[15] = 1;

    this._directionVar.SetValue([ this.direction[0], this.direction[1], this.direction[2], this.sunSize ]);

    const direction = vec4.fromValues(this.direction[0], this.direction[1], this.direction[2], 0);
    vec4.transformMat4(direction, direction, Tr2Renderer.GetViewTransform());
    vec4.transformMat4(direction, direction, frustum.projectionMatrix);
    direction[0] /= direction[3];
    direction[1] /= direction[3];

    const distanceToEdge = 1 - Math.min(1 - Math.abs(direction[0]), 1 - Math.abs(direction[1]));
    const distanceToCenter = Math.sqrt(direction[0] * direction[0] + direction[1] * direction[1]);
    const radialAngle = Math.atan2(direction[1], direction[0]) + Math.PI;

    for (let i = 0; i < this.distanceToEdgeCurves.length; i++)
    {
      const curve = this.distanceToEdgeCurves[i];
      curve.UpdateValue(distanceToEdge);
    }
    for (let j = 0; j < this.distanceToCenterCurves.length; j++)
    {
      const curve = this.distanceToCenterCurves[j];
      curve.UpdateValue(distanceToCenter);
    }
    for (let k = 0; k < this.radialAngleCurves.length; k++)
    {
      const curve = this.radialAngleCurves[k];
      curve.UpdateValue(radialAngle);
    }
    for (let l = 0; l < this.xDistanceToCenter.length; l++)
    {
      const curve = this.xDistanceToCenter[l];
      curve.UpdateValue(direction[0] + 10);
    }
    for (let m = 0; m < this.yDistanceToCenter.length; m++)
    {
      const curve = this.yDistanceToCenter[m];
      curve.UpdateValue(direction[1] + 10);
    }
    for (let n = 0; n < this.bindings.length; n++)
    {
      const binding = this.bindings[n];
      binding.CopyValue();
    }
  }

  /**
   * Carbon GetRenderables (cpp:278-296): nothing unless displayed and visible;
   * each flare child's renderables, then this lensflare itself for its mesh.
   *
   * @implemented
   * @param {TriFrustum} _frustum This frame's frustum (unused, as in Carbon).
   * @param {Array} renderables Out: the renderables.
   * @returns {Array} `renderables`.
   * @carbon
   */
  GetRenderables(_frustum, renderables)
  {
    if (!this.display || !this.isVisible) return renderables;

    for (let i = 0; i < this.flares.length; i++)
    {
      const flare = this.flares[i];
      flare.GetRenderables__Impostors(renderables, null);
    }
    if (this.mesh) renderables.push(this);
    return renderables;
  }

  /**
   * Carbon EveLensflare::GetBatches delegates the selected mesh areas (cpp:381-387).
   *
   * @implemented
   * @carbon
   * @param {ITriRenderBatchAccumulator} batches Receives the mesh batches.
   * @param {number} batchType The TriBatchType that selects the mesh areas.
   * @param {Tr2PerObjectData} perObjectData The per-object data handed to the mesh.
   * @param {number} _reason The render reason; unused.
   */
  GetBatches(batches, batchType, perObjectData, _reason)
  {
    if (this.mesh)
    {
      this.mesh.GetBatches(batches, this.mesh.GetAreas(batchType), perObjectData);
    }
  }

  /**
   * Carbon EveLensflare::HasTransparentBatches is always false (cpp:389-392).
   *
   * @implemented
   * @carbon
   * @returns {boolean} Always false.
   */
  HasTransparentBatches()
  {
    return false;
  }

  /**
   * Carbon EveLensflare::GetSortValue is the constant one (cpp:394-397).
   *
   * @implemented
   * @carbon
   * @returns {number} Always 1.
   */
  GetSortValue()
  {
    return 1;
  }

  /**
   * Carbon EveLensflare::GetPerObjectData (cpp:399-410): directionScale =
   * (direction, sunSize); indices[0]/[1] from the optional occlusion offsets
   * (null uploads 0). indices[2] and [3] are NEVER written in Carbon - the
   * per-element writes keep that arena-garbage parity. The struct registers
   * with stages ["vs", "ps"]: one payload, same bytes bound to both slots
   * (cpp:24-38).
   *
   * @implemented
   * @carbon
   * @param {ITriRenderBatchAccumulator} accumulator Allocates the per-object data.
   * @returns {Tr2PerObjectData} The filled EveLensflarePerObjectData.
   */
  GetPerObjectData(accumulator)
  {
    const data = accumulator.Alloc("EveLensflarePerObjectData");

    data.Set("directionScale", [this.direction[0], this.direction[1], this.direction[2], this.sunSize]);
    data.SetIndex("indices", 0, [this.occlusionOffset ?? 0]);
    data.SetIndex("indices", 1, [this.backgroundOcclusionOffset ?? 0]);

    return data;
  }

  /**
   * Returns this lensflare's occlusion-buffer slots. Carbon holds them as
   * Tr2OcclusionBuffer::Offset shared_ptrs whose deleter frees the slot when
   * the lensflare is destroyed (EveOccluder.cpp:36, 70-74); JavaScript has no
   * destructor, so the owner removing a lensflare calls this. Controllers unlink
   * with DELETING as in EveLensflare.cpp:129-135.
   *
   *
   * @adapted no shared_ptr deleter: the two occlusion-buffer slots are freed here.
   * @returns {void}
   * Carbon: ~EveLensflare (trinity/trinity/Eve/EveLensflare.cpp:129-135).
   * @adapted Detaches the owned controller-list observer as BlueList member destruction does (blueexposure/include/BlueListUtil.h:198-204).
   * @adapted Existing JS cleanup runs through graph dispatch; ownership and callers are unchanged.
   */
  _Destructor()
  {
    for (let i = 0; i < this.controllers.length; i++)
    {
      const controller = this.controllers[i];
      controller.Unlink(UnlinkReason.DELETING);
    }
    const occlusionBuffer = Tr2OcclusionBuffer.getInstance();
    occlusionBuffer.DestroyOffset(this.occlusionOffset);
    occlusionBuffer.DestroyOffset(this.backgroundOcclusionOffset);
    this.occlusionOffset = null;
    this.backgroundOcclusionOffset = null;
    this.controllers.SetNotify(null);
  }



  /**
   * Leaves starting all curve sets to owners that override this native default.
   *
   * @implemented
   * @returns {void}
   * @carbon
   * @delegates ITr2CurveSetOwner#PlayAllCurveSets
   */
  PlayAllCurveSets()
  {
    return ITr2CurveSetOwner.prototype.PlayAllCurveSets.call(this);
  }

  /**
   * Leaves stopping all curve sets to owners that override this native default.
   *
   * @implemented
   * @returns {void}
   * @carbon
   * @delegates ITr2CurveSetOwner#StopAllCurveSets
   */
  StopAllCurveSets()
  {
    return ITr2CurveSetOwner.prototype.StopAllCurveSets.call(this);
  }

  /**
   * Reads one named controller variable.
   *
   * @adapted Returns a value or null in place of Carbon's boolean plus float output.
   * @param {string} _name The variable's name.
   * @returns {number|null} Its value, or null when no controller exposes it.
   * @carbon
   * @delegates ITr2ControllerOwner#GetControllerValueByName
   */
  GetControllerValueByName(_name)
  {
    return ITr2ControllerOwner.prototype.GetControllerValueByName.call(this, _name);
  }

  /**
   * Names the roots a dynamic binding path may start from.
   *
   * Carbon's default contributes the owner itself, and so does this one: an
   * object with no other roots to offer is still a binding root.
   *
   * @adapted Writes the receiver into a JavaScript object map and returns that map.
   * @param {object} out Caller-owned map, mutated in place.
   * @returns {object} The same map.
   * @carbon
   * @delegates ITr2ControllerOwner#GetBindingRoots
   */
  GetBindingRoots(out)
  {
    return ITr2ControllerOwner.prototype.GetBindingRoots.call(this, out);
  }

  /**
   * Adopts a controller, however it arrived - SOF, a resource, or code.
   *
   * @implemented
   * @param {object} _controller An `ITr2Controller`.
   * @carbon
   * @returns {void}
   * @delegates ITr2ControllerOwner#AddController
   */
  AddController(_controller)
  {
    return ITr2ControllerOwner.prototype.AddController.call(this, _controller);
  }
}
