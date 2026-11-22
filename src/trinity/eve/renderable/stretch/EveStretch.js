import { CjsGraph } from "../../../../global/graph/CjsGraph.js";
import { exposure as be } from "#be";
import { EveEntity } from "../../EveEntity.js";
import { ITr2LightOwner } from "../../lights/ITr2LightOwner.js";
import { ITr2DebugRenderable } from "../../../../global/interfaces/ITr2DebugRenderable.js";
// Source: trinity/trinity/Eve/Renderable/Stretch/EveStretch.h
// Source: trinity/trinity/Eve/Renderable/Stretch/EveStretch.cpp
import "#consts/trinity";
import { Tr2Lod } from "#consts/trinity";
import { IEveSpaceObject2 } from "../../IEveSpaceObject2.js";
import { IEveTransform } from "../../IEveTransform.js";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { type } from "#schema";
import { getRegisteredConstructor } from "../../../../global/blueexposure/registry.js";
import { INotify, IsMatch, CcpTime, BlueList } from "#blue";
import { IEveFiringEffectElement } from "../../IEveFiringEffectElement.js";
import { EveComponentType } from "../../EntityComponents.js";
import { TriFloat } from "../../../core/variable/TriFloat.js";
import { Tr2CurveScalar } from "../../../curves/curve/Tr2CurveScalar.js";
import { CjsStretchRuntime } from "./CjsStretchRuntime.js";
import { sph3 } from "#math/sph3";
import { Tr2Light } from "../../lights/Tr2Light.js";
import { TriCurveSet } from "../../../curves/TriCurveSet.js";


/**
 * An effect drawn between a source point and a destination point, hosting
 * transform children pinned at each end, stretched along the span, and
 * travelling from one end to the other.
 */
@be.define({
  name: "EveStretch",
  // EveStretch.h:20-26: the C++ base list, in Carbon's order.
  inherit: [ IEveFiringEffectElement, INotify, IEveTransform, IEveSpaceObject2, ITr2DebugRenderable, ITr2LightOwner, EveEntity ],
  // EveStretch_Blue.cpp:13-146, in Carbon's order.
  interfaces: [ INotify, IEveTransform, IEveSpaceObject2, IEveFiringEffectElement, ITr2DebugRenderable, ITr2LightOwner, EveEntity ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "display", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.METHOD, "Start", be.WRAP ],
    [ be.ATTR, "update", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "source", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "dest", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sourceObject", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "destObject", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "stretchObject", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "moveObject", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sourceLights", be.READ | be.PERSIST ],
    [ be.ATTR, "destLights", be.READ | be.PERSIST ],
    [ be.ATTR, "progressCurve", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "startTime", be.READ ],
    [ be.ATTR, "moveCompletion", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "moveCompleted", be.READWRITE ],
    [ be.ATTR, "moving", be.READWRITE ],
    [ be.ATTR, "curveSets", be.READ | be.PERSIST ],
    [ be.ATTR, "length", be.READ | be.PERSIST ],
    [ be.ATTR, "lodLevel", be.READ ],
    [ be.ATTR, "useCurveLod", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "audio", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "stretchAudio", be.READWRITE | be.PERSIST ]
  ]
})
export class EveStretch extends IEveFiringEffectElement
{

  /**
   * Carbon EveStretch.cpp:43: display controls component registry membership.
   *
   * @implemented
   * @carbon
   */

  OnModified(names)
  {
    if (IsMatch(names, "display")) this.ReRegister();
    return true;
  }

 @type.string
  name = "";

 @type.object.ref("ITriVectorFunction")
  source = null;

 @type.object.ref("ITriVectorFunction")
  dest = null;

 @type.object.ref("IStretchAudio")
  stretchAudio = null;
  @type.int32
  @type.enum("trinity.Tr2Lod")
  lodLevel = 0;

 @type.object.ref("ITriScalarFunction")
  progressCurve = null;

 @type.object.ref("TriCurveSet")
  moveCompletion = null;

 @type.list("TriCurveSet")
  curveSets = new BlueList(TriCurveSet, { className: "TriCurveSet" });

 @type.object.ref("TriFloat")
  length = new TriFloat();
  @type.boolean
  moving = false;
  @type.boolean
  moveCompleted = false;


 @type.boolean
  display = true;

 @type.boolean
  update = true;

 @type.list("Tr2Light")
  destLights = new BlueList(Tr2Light, { className: "Tr2Light" });

 @type.list("Tr2Light")
  sourceLights = new BlueList(Tr2Light, { className: "Tr2Light" });

 @type.object.ref("EveTransform")
  destObject = null;

 @type.object.ref("EveTransform")
  sourceObject = null;

 @type.object.ref("EveTransform")
  stretchObject = null;

 @type.boolean
  useCurveLod = true;
  @type.float64
  startTime = -1;

 @type.object.ref("ITr2Audio")
  audio = null;

 @type.object.ref("EveTransform")
  moveObject = null;

  /** @carbon */
  _sourcePosition = vec3.create();
  /** @carbon */
  _destinationPosition = vec3.create();
  /** @carbon */
  _sourceTransform = mat4.create();
  /** @carbon */
  _destinationTransform = mat4.create();
  _useTransforms = false;
  _displaySource = true;
  _displayDestination = true;
  _sourceScale = 1;
  _destinationScale = 1;
  _negativeZ = false;

  /**
   * Samples the source and destination position curves for the frame; with no
   * source curve the source position falls back to the translation of the
   * transform last given to SetSourceTransform. Skipped entirely while update is
   * false.
   *
   * @implemented
   */
  UpdateSynchronous(context)
  {
    if (!this.update) return true;
    // Carbon EveStretch.cpp:57-75: source and destination update through their Be::Time overloads.
    const time = context.GetTime();
    if (this.source) this.source.Update__Ticks(time, this._sourcePosition);
    else if (this._useTransforms) mat4.getTranslation(this._sourcePosition, this._sourceTransform);
    if (this.dest) this.dest.Update__Ticks(time, this._destinationPosition);
    return true;
  }

  /**
   * Carbon's IEveSpaceObject2 spelling of UpdateSynchronous; forwards unchanged.
   *
   * @carbon
   */

  UpdateSyncronous(context)
  {
    return this.UpdateSynchronous(context);
  }

  /**
   * Advances the curves, records the endpoint separation in length, forwards the
   * asynchronous phase to the displayed endpoint children plus the stretch and
   * move children, and feeds both audio objects the current endpoints.
   *
   * @adapted Carbon splits synchronous and asynchronous work; the browser graph keeps both
   *   phases but executes child calls serially.
   */
  UpdateAsynchronous(context)
  {
    if (!this.update) return true;
    this.UpdateCurves(context);
    this.length.value = vec3.distance(this._sourcePosition, this._destinationPosition);
    if (this.sourceObject && this._displaySource) this.sourceObject.Update(context);
    if (this.stretchObject) this.stretchObject.Update(context);
    if (this.moveObject) this.moveObject.Update(context);
    if (this.destObject && this._displayDestination) this.destObject.Update(context);
    // Carbon dynamic_cast<Tr2AudioStretchBase*>( m_audio ) (EveStretch.cpp:111-114); the audio layer registers the class.
    const audioBase = getRegisteredConstructor("Tr2AudioStretchBase");
    const stretchAudioBase = audioBase ? CjsGraph.cast(this.audio, audioBase) : null;
    if (stretchAudioBase) stretchAudioBase.Update(this._sourcePosition, this._destinationPosition);
    if (this.stretchAudio)
    {
      this.stretchAudio.Update(this._sourcePosition, this._destinationPosition);
    }
    return true;
  }

  /**
   * Carbon's IEveSpaceObject2 spelling of UpdateAsynchronous; forwards
   * unchanged.
   *
   * @carbon
   */

  UpdateAsyncronous(context)
  {
    return this.UpdateAsynchronous(context);
  }

  /**
   * IEveFiringEffectElement synchronous hook; EveStretch does all of its firing
   * work in the asynchronous phase, so this only reports success.
   *
   * @carbon
   */

  UpdateEffectSync(context)
  {
    void context;
    return true;
  }

  /**
   * IEveFiringEffectElement asynchronous hook; runs both update phases through
   * Update.
   *
   * @carbon
   */

  UpdateEffectAsync(context)
  {
    return this.Update(context);
  }

  /**
   * Runs both update phases in order, for callers that drive the stretch outside the scene's split synchronous/asynchronous pass.
   *
   * @implemented
   * @carbon
   */

  Update__UpdateContext(updateContext)
  {
    this.UpdateSynchronous(updateContext);
    this.UpdateAsynchronous(updateContext);
    return true;
  }

  /**
   * Carbon's Update( const EveUpdateContext& ) under its bare name (rule 11).
   *
   * @implemented
   * @carbon
   */

  Update(updateContext)
  {
    return this.Update__UpdateContext(updateContext);
  }

  /**
   * Carbon EveStretch::UpdateCurves (EveStretch.cpp:138-171), in its order: the
   * progress curve takes the time since startTime (latched on the first frame
   * after StartMoving), then the move-completion set and the curve sets take the
   * ABSOLUTE scene time, all in seconds.
   *
   * @adapted Carbon's curve-LOD gate (`m_useCurveLod` with
   *   EveLODHelper::ShouldUpdate on m_lodLevel) is not applied. lodLevel is set by
   *   UpdateVisibility's child LOD merge, which is not ported, so the gate would
   *   read the default level and update the curves once a second.
   * @carbon
   */

  UpdateCurves(context)
  {
    const time = context.GetTime();
    if (!this.update) return;
    if (this.moving && this.startTime === -1) this.startTime = time;
    if (this.moving && this.progressCurve) this.progressCurve.UpdateValue(CcpTime.timeAsDouble(time - this.startTime));
    if (this.moveCompletion) this.moveCompletion.Update(CcpTime.timeAsDouble(time));
    for (const curveSet of this.curveSets) curveSet.Update(CcpTime.timeAsDouble(time));
  }

  /**
   * Places the endpoint, stretch and move children for the frame (Carbon EveStretch.cpp:175-294). The direction runs from
   * the destination back to the source. The source child points its Y axis along it, or in transform mode takes the
   * source transform under a -90 degree X correction. The destination child points its Y axis along it at its scale. The
   * stretch child is turned by TriQuaternionArcFromForward (which turns -Z onto the direction; the direction is first
   * flipped to source-to-destination unless the stretch is -Z forward) and scaled in Z by the length, or in transform
   * mode the source transform's Z is scaled by the length. The move child is turned the same way and slides from source
   * to destination with the progress curve. Carbon quirk, kept: the move direction is flipped once more when not -Z
   * forward, so when a stretch child was placed both flips cancel.
   *
   * @adapted the child LOD merge is not ported; parentTransform is unused, as in Carbon.
   * @carbon
   */

  UpdateVisibility(context, _parentTransform = EveStretch._identity)
  {
    if (!this.display) return;
    const { vec3_0, vec3_1, vec3_2, quat_0, mat4_0 } = EveStretch.scratch;
    vec3.normalize(vec3_0, vec3.subtract(vec3_0, this._sourcePosition, this._destinationPosition));
    const scalingLength = this.length.value;

    if (this.sourceObject && this._displaySource)
    {
      // Artwork is authored aligned to the y-axis rather than z, so transform mode adds a rotation.
      if (this._useTransforms) mat4.multiply(mat4_0, this._sourceTransform, EveStretch._sourceCorrection);
      else mat4.fromRotationTranslation(mat4_0, quat.rotationArcCarbon(quat_0, EveStretch._yAxis, vec3_0), this._sourcePosition);
      this.sourceObject.UpdateVisibility(context, mat4_0);
    }

    if (this.destObject && this._displayDestination)
    {
      vec3.set(vec3_2, this._destinationScale, this._destinationScale, this._destinationScale);
      mat4.fromRotationTranslationScale(mat4_0, quat.rotationArcCarbon(quat_0, EveStretch._yAxis, vec3_0), this._destinationPosition, vec3_2);
      this.destObject.UpdateVisibility(context, mat4_0);
    }

    if (this.stretchObject)
    {
      if (this._useTransforms)
      {
        // Carbon ScalingMatrix(1, 1, length) * m_sourceTransform: the source's Z axis stretched over the length.
        mat4.copy(mat4_0, this._sourceTransform);
        mat4_0[8] *= scalingLength;
        mat4_0[9] *= scalingLength;
        mat4_0[10] *= scalingLength;
      }
      else
      {
        if (!this._negativeZ) vec3.negate(vec3_0, vec3_0);
        vec3.set(vec3_2, 1, 1, scalingLength);
        mat4.fromRotationTranslationScale(mat4_0, quat.arcFromForwardCarbon(quat_0, vec3_0), this._sourcePosition, vec3_2);
      }
      this.stretchObject.UpdateVisibility(context, mat4_0);
    }

    if (this.moveObject)
    {
      if (!this._negativeZ) vec3.negate(vec3_0, vec3_0);
      quat.arcFromForwardCarbon(quat_0, vec3_0);
      vec3.copy(vec3_1, this._sourcePosition);
      const progressCurve = CjsGraph.cast(this.progressCurve, Tr2CurveScalar);
      if (this.progressCurve)
      {
        const progress = progressCurve ? progressCurve.GetCurrentValue() : 0;
        if (progress >= 1 && !this.moveCompleted)
        {
          if (this.moveCompletion) this.moveCompletion.Play();
          this.moveObject.SetDisplay(false);
          this.moveCompleted = true;
        }
        vec3.lerp(vec3_1, this._sourcePosition, this._destinationPosition, progress);
      }
      mat4.fromRotationTranslation(mat4_0, quat_0, vec3_1);
      this.moveObject.UpdateVisibility(context, mat4_0);
    }
  }

  /**
   * Carbon's GetRenderables( renderables ): forwards with no impostor manager.
   *
   * @implemented
   * @carbon
   */

  GetRenderables(out)
  {
    return this.GetRenderables__Impostors(out, null);
  }

  /**
   * Appends the displayed children's renderables to out; this package stops at collection, and runtime-engine turns the collected objects into draw batches.
   *
   * @adapted Appends renderables to a JavaScript array and returns it; the caller submits
   *   the collected objects.
   * @returns {Array} out
   * @carbon
   */

  GetRenderables__Impostors(out, impostors)
  {
    if (!this.display) return out;
    if (this.sourceObject && this._displaySource) this.sourceObject.GetRenderables__Impostors(out, impostors);
    if (this.destObject && this._displayDestination) this.destObject.GetRenderables__Impostors(out, impostors);
    if (this.stretchObject) this.stretchObject.GetRenderables__Impostors(out, impostors);
    if (this.moveObject) this.moveObject.GetRenderables__Impostors(out, impostors);
    return out;
  }

  /**
   * Restarts the travelling child from the source end: clears the latched start
   * time and the completion flag, re-shows the move child and fires the stretch
   * audio event.
   *
   * @implemented
   * @carbon
   */

  StartMoving()
  {
    this.startTime = -1;
    this.moving = true;
    this.moveCompleted = false;
    if (this.moveObject) this.moveObject.SetDisplay(true);
    // Carbon dynamic_cast<Tr2AudioStretchAuto*>( m_audio ) (cpp:340-343).
    const autoAudio = EveStretch._GetAutoAudio(this.audio);
    if (autoAudio) autoAudio.TriggerStretchEvent();
  }

  /**
   * Starts the travelling child and plays the first curve set.
   *
   * @implemented
   */
  Start()
  {
    this.StartMoving();
    if (this.curveSets.length) this.curveSets[0].Play();
  }

  /**
   * Shows or hides the whole stretch, gating visibility, renderable collection
   * and light contribution.
   *
   * @implemented
   * @carbon
   */

  SetDisplay(display)
  {
    this.display = !!display;
  }

  /**
   * Pins the source endpoint to a plain position, which also switches the
   * stretch out of transform mode so the source orientation is derived from the
   * span again.
   *
   * @implemented
   * @carbon
   */

  SetSourcePosition(value)
  {
    this._useTransforms = false;
    vec3.copy(this._sourcePosition, value);
  }

  /**
   * Pins the destination endpoint and rebuilds its transform as a pure
   * translation.
   *
   * @implemented
   * @carbon
   */

  SetDestinationPosition(value)
  {
    vec3.copy(this._destinationPosition, value);
    CjsStretchRuntime.translationMatrix(value, this._destinationTransform);
  }

  /**
   * Pins the source endpoint from a full transform and switches the stretch into
   * transform mode, so UpdateVisibility uses the supplied orientation instead of
   * deriving one from the two endpoints.
   *
   * @implemented
   * @carbon
   */

  SetSourceTransform(value)
  {
    this._useTransforms = true;
    mat4.copy(this._sourceTransform, value);
    mat4.getTranslation(this._sourcePosition, value);
  }

  /**
   * Pins the destination endpoint from a full transform and takes its position
   * from that transform's translation.
   *
   * @implemented
   * @carbon
   */

  SetDestinationTransform(value)
  {
    mat4.copy(this._destinationTransform, value);
    mat4.getTranslation(this._destinationPosition, value);
  }

  /**
   * Reverses the direction the stretch child is scaled along, for effects
   * authored pointing down -Z.
   *
   * @implemented
   * @carbon
   */

  SetIsNegZForward(value)
  {
    this._negativeZ = !!value;
  }

  /**
   * Longest curve-set duration in seconds, each divided by that set's own time
   * scale.
   *
   * @implemented
   * @carbon
   */

  GetCurveDuration()
  {
    let duration = 0;
    for (const curveSet of this.curveSets)
    {
      duration = Math.max(duration, curveSet.GetMaxCurveDuration() / curveSet.GetTimeScale());
    }
    return duration;
  }

  /**
   * Begins a firing cycle by curve-set name convention: play_start and play_loop are played from -delay, play_end is stopped, and the audio outburst/impact/stretch events are triggered. Starting play_start also restarts the travelling child.
   *
   * @implemented
   * @param {Number} [delay] - seconds the curve sets wait before reaching time zero
   * @carbon
   */

  StartFiring(delay = 0)
  {
    for (const curveSet of this.curveSets)
    {
      if (!curveSet) continue;
      const name = curveSet.GetName();
      if (name === "play_start")
      {
        curveSet.PlayFrom(-delay);
        this.StartMoving();
      }
      else if (name === "play_loop") curveSet.PlayFrom(-delay);
      else if (name === "play_end") curveSet.Stop();
    }
    // Carbon cpp:464-475: the Tr2AudioStretchAuto events, then the stretch audio starts.
    const autoAudio = EveStretch._GetAutoAudio(this.audio);
    if (autoAudio)
    {
      autoAudio.TriggerOutburstEvent();
      autoAudio.TriggerImpactEvent();
      autoAudio.TriggerStretchEvent();
    }
    if (this.stretchAudio)
    {
      this.stretchAudio.Start();
    }
  }

  /**
   * Ends a firing cycle: play_start and play_loop stop, play_end plays, the
   * travelling child restarts and the stretch audio stops.
   *
   * @implemented
   * @carbon
   */

  StopFiring()
  {
    for (const curveSet of this.curveSets)
    {
      if (!curveSet) continue;
      const name = curveSet.GetName();
      if (name === "play_start")
      {
        curveSet.Stop();
        this.StartMoving();
      }
      else if (name === "play_loop") curveSet.Stop();
      else if (name === "play_end") curveSet.Play();
    }
    if (this.stretchAudio)
    {
      this.stretchAudio.Stop();
    }
  }

  /**
   * Sets both endpoints from a firing call, accepting either a 16-element source
   * transform or a source position, and marks the stretch as -Z forward.
   *
   * @implemented
   * @carbon
   */

  SetFiringTransform(source, destination)
  {
    if (source?.length === 16) this.SetSourceTransform(source);
    else this.SetSourcePosition(source);
    this.SetDestinationPosition(destination);
    this.SetIsNegZForward(true);
  }

  /**
   * Selects which endpoint children take part in updates, visibility, renderable
   * collection and light contribution.
   *
   * @implemented
   * @carbon
   */

  DisplayEndPoints(displaySource, displayDestination)
  {
    this._displaySource = !!displaySource;
    this._displayDestination = !!displayDestination;
  }

  /**
   * Uniform scale applied to the source endpoint child's basis and to its light
   * placement.
   *
   * @implemented
   * @carbon
   */

  SetSourceObjectScale(scale)
  {
    this._sourceScale = Number(scale);
  }

  /**
   * Uniform scale applied to the destination endpoint child's basis and to its
   * light placement.
   *
   * @implemented
   * @carbon
   */

  SetDestObjectScale(scale)
  {
    this._destinationScale = Number(scale);
  }

  /**
   * IEveFiringEffectElement intensity hook; EveStretch has no intensity term of
   * its own.
   *
   * @adapted
   */
  SetIntensity(_intensity)
  {
  }

  /**
   * Carbon GetBoundingSphere (EveStretch.cpp:363-394): the union of the
   * destination, source and stretch children's spheres, in that order; the
   * travelling child is not included.
   *
   * @implemented
   * @param {vec4} out - packed (x, y, z, radius), written when any child contributes
   * @param {number} [query] - BoundingSphereQuery forwarded to the children
   * @returns {Boolean} whether any child contributed a sphere
   * @carbon
   */

  GetBoundingSphere(out, query = 0)
  {
    let valid = false;
    for (const child of [this.destObject, this.sourceObject, this.stretchObject])
    {
      if (child && child.GetBoundingSphere(EveStretch._sphere, query))
      {
        // BoundingSphereSetOrUpdate: the first sphere is copied, later ones grow it.
        if (valid) sph3.union(out, out, EveStretch._sphere);
        else vec4.copy(out, EveStretch._sphere);
        valid = true;
      }
    }
    return valid;
  }

  /**
   * Offers the source and destination lights to the light manager at their
   * endpoint positions, each scaled by its endpoint scale; a hidden stretch or a
   * hidden endpoint contributes nothing.
   *
   * @adapted Forwards light collection to the authored child objects through the supplied
   *   light manager.
   * @carbon
   */

  GetLights(lightManager)
  {
    if (!this.display) return;
    const source = CjsStretchRuntime.translationMatrix(this._sourcePosition, EveStretch._lightSource, this._sourceScale);
    const destination = CjsStretchRuntime.translationMatrix(this._destinationPosition, EveStretch._lightDestination, this._destinationScale);
    if (this._displaySource) for (const light of this.sourceLights) light.AddLight(lightManager, source, this._sourceScale);
    if (this._displayDestination) for (const light of this.destLights) light.AddLight(lightManager, destination, this._destinationScale);
  }

  /**
   * Carbon EveStretch::RegisterComponents (cpp:606-613): LightOwner leaf
   * self-registration. Gate m_display.
   *
   * @implemented
   * @carbon
   */

  RegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry && this.display)
    {
      registry.RegisterComponent(EveComponentType.LightOwner, this);
    }
  }

  /**
   * Carbon: UpdateModelCenterWorldPosition (trinity/trinity/Eve/Renderable/Stretch/EveStretch.h:49). Leaves position untouched.
   *
   * @implemented
   * @carbon
   */
  UpdateModelCenterWorldPosition(position, t)
  {
  }

  /**
   * Carbon: GetModelCenterWorldPosition (trinity/trinity/Eve/Renderable/Stretch/EveStretch.h:50). Leaves position untouched.
   *
   * @implemented
   * @carbon
   */
  GetModelCenterWorldPosition(position)
  {
  }

  /**
   * Carbon: GetLocalBoundingBox (trinity/trinity/Eve/Renderable/Stretch/EveStretch.h:51-54). No local box; leaves outputs untouched.
   *
   * @implemented
   * @carbon
   */
  GetLocalBoundingBox(min, max)
  {
    return false;
  }

  /**
   * Carbon: GetLocalToWorldTransform (trinity/trinity/Eve/Renderable/Stretch/EveStretch.h:55-58). Writes identity into caller storage.
   *
   * @implemented
   * @carbon
   */
  GetLocalToWorldTransform(transform)
  {
    mat4.identity(transform);
  }

  /**
   * Carbon: GetLODLevel (trinity/trinity/Eve/Renderable/Stretch/EveStretch.h:76-79). Returns the stored LOD.
   *
   * @implemented
   * @carbon
   */
  GetLODLevel()
  {
    return this.lodLevel;
  }

  static Tr2Lod = Tr2Lod;
  static _identity = mat4.create();
  /** The audio as Carbon's Tr2AudioStretchAuto, or null; the audio layer registers the class. */
  static _GetAutoAudio(audio)
  {
    const autoType = getRegisteredConstructor("Tr2AudioStretchAuto");
    return autoType ? CjsGraph.cast(audio, autoType) : null;
  }

  static _sphere = vec4.create();
  static _lightSource = mat4.create();
  static _lightDestination = mat4.create();
  static _sourceCorrection = mat4.fromXRotation(mat4.create(), -Math.PI * 0.5);
  static _yAxis = vec3.fromValues(0, 1, 0);
  static scratch = { vec3_0: vec3.create(), vec3_1: vec3.create(), vec3_2: vec3.create(), quat_0: quat.create(), mat4_0: mat4.create() };

  /**
   * Carbon: EveStretch::GetDebugOptions (trinity/trinity/Eve/Renderable/Stretch/EveStretch.h:126), `void GetDebugOptions( Tr2DebugRendererOptions& options )`.
   *
   * @notImplemented
   * @param {Tr2DebugRendererOptions} options Debug options to fill.
   * @throws {Error} Always.
   * @carbon
   */
  GetDebugOptions(options)
  {
    throw new Error("EveStretch.GetDebugOptions is not implemented in CarbonEngineJS.");
  }

  /**
   * Carbon: EveStretch::RenderDebugInfo (trinity/trinity/Eve/Renderable/Stretch/EveStretch.h:127), `void RenderDebugInfo( ITr2DebugRenderer2& renderer )`.
   *
   * @notImplemented
   * @param {ITr2DebugRenderer2} renderer Debug renderer to draw into.
   * @throws {Error} Always.
   * @carbon
   */
  RenderDebugInfo(renderer)
  {
    throw new Error("EveStretch.RenderDebugInfo is not implemented in CarbonEngineJS.");
  }
}
