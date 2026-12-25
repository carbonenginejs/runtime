import { exposure as be } from "#be";
import { EveEntity } from "../../EveEntity.js";
import { ITr2LightOwner } from "../../lights/ITr2LightOwner.js";
import { ITr2DebugRenderable } from "../../../../blue/interfaces/ITr2DebugRenderable.js";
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
import { meta, type } from "#schema";
import { BeClasses, getRegisteredConstructor } from "#exposure/registry";
import { INotify, IsMatch, CcpTime, BlueList } from "#blue";
import { IEveFiringEffectElement } from "../../IEveFiringEffectElement.js";
import { EveComponentType } from "../../EntityComponents.js";
import { TriFloat } from "../../../core/variable/TriFloat.js";
import { Tr2CurveScalar } from "../../../curves/curve/Tr2CurveScalar.js";
import { CjsStretchRuntime } from "./CjsStretchRuntime.js";
import { sph3 } from "#math/sph3";
import { Tr2Light } from "../../lights/Tr2Light.js";
import { EveLODHelper } from "../../EveLODHelper.js";
import { TriCurveSet } from "../../../curves/TriCurveSet.js";
import { TelemetryZone } from "../../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../../global/statistics/trinityTelemetryCategory.js";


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
  // Inherited from EveEntity (EveEntity.h:58-61); its constructor body is empty (EveEntity.cpp:36-41).

  /**
   * m_registry (EveComponentRegistry*) - runtime-only.
   *
   * @carbon
   */
  registry = null;

  /**
   * m_componentIndexLookup (std::vector<std::pair<uint32_t, uint32_t>>) - runtime-only.
   *
   * @carbon
   */
  _componentIndexLookup = new Map();

  /**
   * m_indexInRegistry (size_t) - runtime-only.
   *
   * @carbon
   */
  indexInRegistry = -1;

  /**
   * Carbon EveStretch.cpp:43: display controls component registry membership.
   *
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   * @param {string|string[]} names The changed member name or names; only "display" re-registers.
   * @returns {boolean} Always true.
   */
  _OnNotifyMember(names)
  {
    if (IsMatch(names, "display")) this.ReRegister();
    return true;
  }

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /** m_source (ITriVectorFunctionPtr) [READWRITE, PERSIST] */
  @type.object.ref("ITriVectorFunction")
  source = null;

  /** m_dest (ITriVectorFunctionPtr) [READWRITE, PERSIST] */
  @type.object.ref("ITriVectorFunction")
  dest = null;

  /** m_stretchAudio (IStretchAudioPtr) [READWRITE, PERSIST] */
  @type.object.ref("IStretchAudio")
  stretchAudio = null;
  /** m_lodLevel (Tr2Lod) [READ] */
  @type.int32
  @type.enum("trinity.Tr2Lod")
  lodLevel = 0;

  /** m_progressCurve (ITriScalarFunctionPtr) [READWRITE, PERSIST] */
  @type.object.ref("ITriScalarFunction")
  progressCurve = null;

  /** m_moveCompletion (TriCurveSetPtr) [READWRITE, PERSIST] */
  @type.object.ref("TriCurveSet")
  moveCompletion = null;

  /** m_curveSets (PTriCurveSetVector) [READ, PERSIST] */
  @type.list("TriCurveSet")
  curveSets = new BlueList();

  /** m_length (TriFloatPtr) [READ, PERSIST] */
  @type.object.ref("TriFloat")
  length = new TriFloat();
  /** m_moving (bool) [READWRITE] */
  @type.boolean
  moving = false;
  /** m_moveCompleted (bool) [READWRITE] */
  @type.boolean
  moveCompleted = false;


  /** m_display (bool) [READWRITE, PERSIST, NOTIFY] */
  @type.boolean
  display = true;

  /** m_update (bool) [READWRITE, PERSIST] */
  @type.boolean
  update = true;

  /** m_destLights (PTr2LightVector) [READ, PERSIST] */
  @type.list("Tr2Light")
  destLights = new BlueList();

  /** m_sourceLights (PTr2LightVector) [READ, PERSIST] */
  @type.list("Tr2Light")
  sourceLights = new BlueList();

  /** m_destObject (EveTransformPtr) [READWRITE, PERSIST] */
  @type.object.ref("EveTransform")
  destObject = null;

  /** m_sourceObject (EveTransformPtr) [READWRITE, PERSIST] */
  @type.object.ref("EveTransform")
  sourceObject = null;

  /** m_stretchObject (EveTransformPtr) [READWRITE, PERSIST] */
  @type.object.ref("EveTransform")
  stretchObject = null;

  /** m_useCurveLod (bool) [READWRITE, PERSIST] */
  @type.boolean
  useCurveLod = true;
  /** m_startTime (Be::Time) [READ] */
  @type.int64
  startTime = -1;

  /** m_audio (ITr2AudioPtr) [READWRITE, PERSIST] */
  @type.object.ref("ITr2Audio")
  @meta.ui({
    hidden: true,
    deprecated: true
  })
  audio = null;

  /** m_moveObject (EveTransformPtr) [READWRITE, PERSIST] */
  @type.object.ref("EveTransform")
  moveObject = null;

  /** m_lastCurveUpdateTime (h:131): the time the curves were last updated. @carbon */
  _lastCurveUpdateTime = 0;
  /** @carbon */
  _sourcePosition = vec3.create();
  /** @carbon */
  _destinationPosition = vec3.create();
  /** @carbon */
  _sourceTransform = mat4.create();
  /** @carbon */
  _destinationTransform = mat4.create();
  /** m_useTransformsForStretch (bool): the source transform already aims at the destination. @carbon */
  _useTransformsForStretch = false;
  /** m_displaySourceObject (bool) @carbon */
  _displaySourceObject = true;
  /** m_displayDestObject (bool) @carbon */
  _displayDestObject = true;
  /** m_sourceObjectScale (float) @carbon */
  _sourceObjectScale = 1;
  /** m_destObjectScale (float) @carbon */
  _destObjectScale = 1;
  /** m_isNegZForward (bool): the stretch runs along -z. @carbon */
  _isNegZForward = false;

  /**
   * Samples the source and destination position curves for the frame; with no
   * source curve the source position falls back to the translation of the
   * transform last given to SetSourceTransform. Skipped entirely while update is
   * false.
   *
   * @implemented
   * @param {EveUpdateContext} context Supplies the time, in Blue ticks, that samples the position curves.
   * @returns {boolean} Always true.
   */
  UpdateSynchronous(context)
  {
    if (!this.update) return true;
    // Carbon EveStretch.cpp:57-75: source and destination update through their Be::Time overloads.
    const time = context.GetTime();
    if (this.source) this.source.Update__Ticks(time, this._sourcePosition);
    else if (this._useTransformsForStretch) mat4.getTranslation(this._sourcePosition, this._sourceTransform);
    if (this.dest) this.dest.Update__Ticks(time, this._destinationPosition);
    return true;
  }

  /**
   * Carbon's IEveSpaceObject2 spelling of UpdateSynchronous; forwards unchanged.
   *
   * @carbon
   * @param {EveUpdateContext} context Passed on to UpdateSynchronous.
   * @returns {boolean} UpdateSynchronous's result.
   */
  UpdateSyncronous(context)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveStretch::UpdateSyncronous");
    try
    {
      return this.UpdateSynchronous(context);
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Advances the curves, records the endpoint separation in length, forwards the
   * asynchronous phase to the displayed endpoint children plus the stretch and
   * move children, and feeds both audio objects the current endpoints.
   *
   * @adapted Carbon splits synchronous and asynchronous work; the browser graph keeps both
   *   phases but executes child calls serially.
   * @param {EveUpdateContext} context Passed to UpdateCurves and to the children's Update.
   * @returns {boolean} Always true.
   */
  UpdateAsynchronous(context)
  {
    if (!this.update) return true;
    this.UpdateCurves(context);
    this.length.value = vec3.distance(this._sourcePosition, this._destinationPosition);
    if (this.sourceObject && this._displaySourceObject) this.sourceObject.Update(context);
    if (this.stretchObject) this.stretchObject.Update(context);
    if (this.moveObject) this.moveObject.Update(context);
    if (this.destObject && this._displayDestObject) this.destObject.Update(context);
    // Carbon dynamic_cast<Tr2AudioStretchBase*>( m_audio ) (EveStretch.cpp:111-114); the audio layer registers the class.
    const audioBase = getRegisteredConstructor("Tr2AudioStretchBase");
    const stretchAudioBase = audioBase ? BeClasses.DynamicCast(this.audio, audioBase) : null;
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
   * @param {EveUpdateContext} context Passed on to UpdateAsynchronous.
   * @returns {boolean} UpdateAsynchronous's result.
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
   * @param {EveUpdateContext} context The update context; unused.
   * @returns {boolean} Always true.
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
   * @param {EveUpdateContext} context Passed on to Update.
   * @returns {boolean} Update's result.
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
   * @param {EveUpdateContext} updateContext Passed to both update phases.
   * @returns {boolean} Always true.
   */
  Update__UpdateContext(updateContext)
  {
    this.UpdateSynchronous(updateContext);
    this.UpdateAsynchronous(updateContext);
    return true;
  }

  /**
   * Carbon's Update( const EveUpdateContext& ) under its bare name.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext Passed on to Update__UpdateContext.
   * @returns {boolean} Always true.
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
   * The curves update only when `useCurveLod` is off or EveLODHelper::ShouldUpdate allows it for lodLevel (set by UpdateVisibility).
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} context Supplies the scene time, in Blue ticks.
   */
  UpdateCurves(context)
  {
    const time = context.GetTime();
    if (!this.update) return;
    if (this.moving && this.startTime === -1) this.startTime = time;

    const delta = CcpTime.timeAsDouble(time - this._lastCurveUpdateTime);

    if (!this.useCurveLod || EveLODHelper.ShouldUpdate(this.lodLevel, delta))
    {
      this._lastCurveUpdateTime = time;
      if (this.moving && this.progressCurve) this.progressCurve.UpdateValue(CcpTime.timeAsDouble(time - this.startTime));
      if (this.moveCompletion) this.moveCompletion.Update(CcpTime.timeAsDouble(time));
      for (let i = 0; i < this.curveSets.length; i++)
      {
        const curveSet = this.curveSets[i];
        curveSet.Update(CcpTime.timeAsDouble(time));
      }
    }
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
   * @implemented
   * @carbon
   * @param {EveUpdateContext} context Passed to the children and used to merge the LOD level.
   * @param {mat4} [_parentTransform] The parent transform; unused.
   */
  UpdateVisibility(context, _parentTransform = EveStretch._identity)
  {
    this.lodLevel = Tr2Lod.TR2_LOD_LOW;

    if (!this.display) return;
    const { vec3_0, vec3_1, vec3_2, quat_0, mat4_0 } = EveStretch.scratch;
    vec3.normalize(vec3_0, vec3.subtract(vec3_0, this._sourcePosition, this._destinationPosition));
    const scalingLength = this.length.value;

    if (this.sourceObject && this._displaySourceObject)
    {
      // Artwork is authored aligned to the y-axis rather than z, so transform mode adds a rotation.
      if (this._useTransformsForStretch) mat4.multiply(mat4_0, this._sourceTransform, EveStretch._sourceCorrection);
      else mat4.fromRotationTranslation(mat4_0, quat.rotationArcCarbon(quat_0, EveStretch._yAxis, vec3_0), this._sourcePosition);
      this.sourceObject.UpdateVisibility(context, mat4_0);
      // The object's LOD is the highest of its move, stretch, dest and source object's LODs
      this.lodLevel = EveLODHelper.MergeLOD(this.lodLevel, this.sourceObject.GetLODLevel());
    }

    if (this.destObject && this._displayDestObject)
    {
      vec3.set(vec3_2, this._destObjectScale, this._destObjectScale, this._destObjectScale);
      mat4.fromRotationTranslationScale(mat4_0, quat.rotationArcCarbon(quat_0, EveStretch._yAxis, vec3_0), this._destinationPosition, vec3_2);
      this.destObject.UpdateVisibility(context, mat4_0);
      this.lodLevel = EveLODHelper.MergeLOD(this.lodLevel, this.destObject.GetLODLevel());
    }

    if (this.stretchObject)
    {
      if (this._useTransformsForStretch)
      {
        // Carbon ScalingMatrix(1, 1, length) * m_sourceTransform: the source's Z axis stretched over the length.
        mat4.copy(mat4_0, this._sourceTransform);
        mat4_0[8] *= scalingLength;
        mat4_0[9] *= scalingLength;
        mat4_0[10] *= scalingLength;
      }
      else
      {
        if (!this._isNegZForward) vec3.negate(vec3_0, vec3_0);
        vec3.set(vec3_2, 1, 1, scalingLength);
        mat4.fromRotationTranslationScale(mat4_0, quat.arcFromForwardCarbon(quat_0, vec3_0), this._sourcePosition, vec3_2);
      }
      this.stretchObject.UpdateVisibility(context, mat4_0);
      this.lodLevel = EveLODHelper.MergeLOD(this.lodLevel, this.stretchObject.GetLODLevel());

      // also combine in a LOD based on the sphere around dest and source points. This way we avoid getting
      // too low results when the stretcher is too small (animation!)
      sph3.fromPointsCarbon__TwoPoints(EveStretch._sphere, this._sourcePosition, this._destinationPosition);
      this.lodLevel = EveLODHelper.MergeLOD__SphereUpdateContext(this.lodLevel, EveStretch._sphere, context);
    }

    if (this.moveObject)
    {
      if (!this._isNegZForward) vec3.negate(vec3_0, vec3_0);
      quat.arcFromForwardCarbon(quat_0, vec3_0);
      vec3.copy(vec3_1, this._sourcePosition);
      const progressCurve = BeClasses.DynamicCast(this.progressCurve, Tr2CurveScalar);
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
      this.lodLevel = EveLODHelper.MergeLOD(this.lodLevel, this.moveObject.GetLODLevel());
    }
  }

  /**
   * Carbon's GetRenderables( renderables ): forwards with no impostor manager.
   *
   * @implemented
   * @carbon
   * @param {Array} out Receives the children's renderables.
   * @returns {Array} `out`.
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
   * @param {Array} out Receives the children's renderables.
   * @param {*} impostors The impostor manager, passed on to the children.
   * @returns {Array} out
   * @carbon
   */
  GetRenderables__Impostors(out, impostors)
  {
    if (!this.display) return out;
    if (this.sourceObject && this._displaySourceObject) this.sourceObject.GetRenderables__Impostors(out, impostors);
    if (this.destObject && this._displayDestObject) this.destObject.GetRenderables__Impostors(out, impostors);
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
   * @param {boolean} display True to show the stretch.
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
   * @param {vec3} value The source position.
   */
  SetSourcePosition(value)
  {
    this._useTransformsForStretch = false;
    vec3.copy(this._sourcePosition, value);
  }

  /**
   * Pins the destination endpoint and rebuilds its transform as a pure
   * translation.
   *
   * @implemented
   * @carbon
   * @param {vec3} value The destination position.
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
   * @param {mat4} value The source transform.
   */
  SetSourceTransform(value)
  {
    this._useTransformsForStretch = true;
    mat4.copy(this._sourceTransform, value);
    mat4.getTranslation(this._sourcePosition, value);
  }

  /**
   * Pins the destination endpoint from a full transform and takes its position
   * from that transform's translation.
   *
   * @implemented
   * @carbon
   * @param {mat4} value The destination transform.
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
   * @param {boolean} value True when the effect is authored pointing down -Z.
   */
  SetIsNegZForward(value)
  {
    this._isNegZForward = !!value;
  }

  /**
   * Longest curve-set duration in seconds, each divided by that set's own time
   * scale.
   *
   * @implemented
   * @carbon
   * @returns {number} The longest scaled duration in seconds, or 0.
   */
  GetCurveDuration()
  {
    let duration = 0;
    for (let i = 0; i < this.curveSets.length; i++)
    {
      const curveSet = this.curveSets[i];
      duration = Math.max(duration, curveSet.GetMaxCurveDuration() / curveSet.GetTimeScale());
    }
    return duration;
  }

  /**
   * Begins a firing cycle by curve-set name convention: play_start and play_loop are played from -delay, play_end is stopped, and the audio outburst/impact/stretch events are triggered. Starting play_start also restarts the travelling child.
   *
   * @implemented
   * @param {number} [delay] - seconds the curve sets wait before reaching time zero
   * @carbon
   */
  StartFiring(delay = 0)
  {
    for (let i = 0; i < this.curveSets.length; i++)
    {
      const curveSet = this.curveSets[i];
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
    for (let i = 0; i < this.curveSets.length; i++)
    {
      const curveSet = this.curveSets[i];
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
   * @param {mat4|vec3} source A 16-element source transform, or a source position.
   * @param {vec3} destination The destination position.
   */
  SetFiringTransform(source, destination)
  {
    if (source.length === 16) this.SetSourceTransform(source);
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
   * @param {boolean} displaySource True to include the source endpoint child.
   * @param {boolean} displayDestination True to include the destination endpoint child.
   */
  DisplayEndPoints(displaySource, displayDestination)
  {
    this._displaySourceObject = !!displaySource;
    this._displayDestObject = !!displayDestination;
  }

  /**
   * Uniform scale applied to the source endpoint child's basis and to its light
   * placement.
   *
   * @implemented
   * @carbon
   * @param {number} scale The source endpoint scale.
   */
  SetSourceObjectScale(scale)
  {
    this._sourceObjectScale = Number(scale);
  }

  /**
   * Uniform scale applied to the destination endpoint child's basis and to its
   * light placement.
   *
   * @implemented
   * @carbon
   * @param {number} scale The destination endpoint scale.
   */
  SetDestObjectScale(scale)
  {
    this._destObjectScale = Number(scale);
  }

  /**
   * IEveFiringEffectElement intensity hook; EveStretch has no intensity term of
   * its own.
   *
   * @implemented
   * @param {number} _intensity The intensity; unused.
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
   * @returns {boolean} whether any child contributed a sphere
   * @carbon
   */
  GetBoundingSphere(out, query = 0)
  {
    let valid = false;
    const items = [this.destObject, this.sourceObject, this.stretchObject];
    for (let i = 0; i < items.length; i++)
    {
      const child = items[i];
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
   * @param {Tr2LightManager} lightManager Receives the endpoint lights.
   */
  GetLights(lightManager)
  {
    if (!this.display) return;
    const source = CjsStretchRuntime.translationMatrix(this._sourcePosition, EveStretch._lightSource, this._sourceObjectScale);
    const destination = CjsStretchRuntime.translationMatrix(this._destinationPosition, EveStretch._lightDestination, this._destObjectScale);
    if (this._displaySourceObject) for (let i = 0; i < this.sourceLights.length; i++)
    {
      const light = this.sourceLights[i];
      light.AddLight(lightManager, source, this._sourceObjectScale);
    }
    if (this._displayDestObject) for (let j = 0; j < this.destLights.length; j++)
    {
      const light = this.destLights[j];
      light.AddLight(lightManager, destination, this._destObjectScale);
    }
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
   * @param {vec3} position The position; left untouched.
   * @param {number} t The time; unused.
   */
  UpdateModelCenterWorldPosition(position, t)
  {
  }

  /**
   * Carbon: GetModelCenterWorldPosition (trinity/trinity/Eve/Renderable/Stretch/EveStretch.h:50). Leaves position untouched.
   *
   * @implemented
   * @carbon
   * @param {vec3} position The output position; left untouched.
   */
  GetModelCenterWorldPosition(position)
  {
  }

  /**
   * Carbon: GetLocalBoundingBox (trinity/trinity/Eve/Renderable/Stretch/EveStretch.h:51-54). No local box; leaves outputs untouched.
   *
   * @implemented
   * @carbon
   * @param {vec3} min The output minimum corner; left untouched.
   * @param {vec3} max The output maximum corner; left untouched.
   * @returns {boolean} Always false.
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
   * @param {mat4} transform Receives the identity matrix.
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
   * @returns {number} The Tr2Lod level set by UpdateVisibility.
   */
  GetLODLevel()
  {
    return this.lodLevel;
  }

  /** Tr2Lod (Tr2LodResource.h:7), the type GetLODLevel returns. */
  static Tr2Lod = Tr2Lod;
  static _identity = mat4.create();
  /**
   * The audio as Carbon's Tr2AudioStretchAuto, or null; the audio layer registers the class.
   *
   * @param {*} audio The audio object to cast.
   * @returns {*} The audio as a Tr2AudioStretchAuto, or null.
   */
  static _GetAutoAudio(audio)
  {
    const autoType = getRegisteredConstructor("Tr2AudioStretchAuto");
    return autoType ? BeClasses.DynamicCast(audio, autoType) : null;
  }

  static _sphere = vec4.create();
  static _lightSource = mat4.create();
  static _lightDestination = mat4.create();
  static _sourceCorrection = mat4.fromXRotation(mat4.create(), -Math.PI * 0.5);
  static _yAxis = vec3.fromValues(0, 1, 0);
  static scratch = { vec3_0: vec3.create(), vec3_1: vec3.create(), vec3_2: vec3.create(), quat_0: quat.create(), mat4_0: mat4.create() };

  /**
   * Carbon: EveStretch::GetDebugOptions (trinity/trinity/Eve/Renderable/Stretch/EveStretch.cpp:580-591).
   *
   * @implemented
   * @param {Tr2DebugRendererOptions} options Debug options to fill.
   * @carbon
   */
  GetDebugOptions(options)
  {
    const audio = BeClasses.DynamicCast(this.audio, ITr2DebugRenderable);
    if (audio) audio.GetDebugOptions(options);

    const stretchAudio = BeClasses.DynamicCast(this.stretchAudio, ITr2DebugRenderable);
    if (stretchAudio) stretchAudio.GetDebugOptions(options);
  }

  /**
   * Carbon RenderDebugInfo (EveStretch.cpp:593-604): hands the renderer to the audio, then the stretch audio, each
   * when it is a debug renderable.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer Debug renderer to draw into.
   * @carbon
   */
  RenderDebugInfo(renderer)
  {
    const audio = BeClasses.DynamicCast(this.audio, ITr2DebugRenderable);
    if (audio) audio.RenderDebugInfo(renderer);

    const stretchAudio = BeClasses.DynamicCast(this.stretchAudio, ITr2DebugRenderable);
    if (stretchAudio) stretchAudio.RenderDebugInfo(renderer);
  }

  /**
   * Writes the object's world velocity; a static object writes zero.
   *
   * @implemented
   * @param {Float32Array} velocity Receives the velocity.
   * @carbon
   * @returns {void}
   * @delegates IEveSpaceObject2#GetWorldVelocity
   */
  GetWorldVelocity(velocity)
  {
    return IEveSpaceObject2.prototype.GetWorldVelocity.call(this, velocity);
  }

  /**
   * Fills the per-object VS and PS constant structs.
   *
   * @param {object} _vsData Receives EveSpaceObjectVSData.
   * @param {object} _psData Receives EveSpaceObjectPSData.
   * @carbon
   * @implemented
   * @returns {void}
   * @delegates IEveSpaceObject2#GetPerObjectStructs
   */
  GetPerObjectStructs(_vsData, _psData)
  {
    return IEveSpaceObject2.prototype.GetPerObjectStructs.call(this, _vsData, _psData);
  }

  /**
   * Whether picking may hit this object.
   *
   * @implemented
   * @returns {boolean} True unless the object opts out.
   * @carbon
   * @delegates IEveSpaceObject2#IsPickable
   */
  IsPickable()
  {
    return IEveSpaceObject2.prototype.IsPickable.call(this);
  }

  /**
   * Whether this object occludes audio.
   *
   * @implemented
   * @returns {boolean} False unless the object opts in.
   * @carbon
   * @delegates IEveSpaceObject2#IsAudioOccluder
   */
  IsAudioOccluder()
  {
    return IEveSpaceObject2.prototype.IsAudioOccluder.call(this);
  }

  /**
   * Sets one named variable on the object's procedural containers.
   *
   * @param {string} _name The variable's name.
   * @param {number} _value Its new value.
   * @carbon
   * @implemented
   * @returns {void}
   * @delegates IEveSpaceObject2#SetProceduralContainerVariable
   */
  SetProceduralContainerVariable(_name, _value)
  {
    return IEveSpaceObject2.prototype.SetProceduralContainerVariable.call(this, _name, _value);
  }

  /**
   * Fills the ParentData record passed down to children.
   *
   * @param {object} _parentData Receives the record.
   * @carbon
   * @implemented
   * @returns {void}
   * @delegates IEveSpaceObject2#GetParentData
   */
  GetParentData(_parentData)
  {
    return IEveSpaceObject2.prototype.GetParentData.call(this, _parentData);
  }

  /**
   * Invalidates merged locator state after a structural change.
   *
   * @param {number} _reason A LocatorInvalidationReason.
   * @carbon
   * @implemented
   * @returns {void}
   * @delegates IEveSpaceObject2#InvalidateMergedLocators
   */
  InvalidateMergedLocators(_reason)
  {
    return IEveSpaceObject2.prototype.InvalidateMergedLocators.call(this, _reason);
  }

  /**
   * Leaves adding a light to owners that override this native default.
   *
   * @implemented
   * @param {object} _light The Tr2Light.
   * @returns {void}
   * @carbon
   * @delegates ITr2LightOwner#AddLight
   */
  AddLight(_light)
  {
    return ITr2LightOwner.prototype.AddLight.call(this, _light);
  }

  /**
   * Leaves clearing lights to owners that override this native default.
   *
   * @implemented
   * @returns {void}
   * @carbon
   * @delegates ITr2LightOwner#ClearLights
   */
  ClearLights()
  {
    return ITr2LightOwner.prototype.ClearLights.call(this);
  }

  /**
   * Whether this entity currently belongs to a component registry.
   * Carbon: EveEntity::IsInRegistry (EveEntity.cpp:52-55), inherited unchanged.
   *
   * @implemented
   * @returns {boolean} True while registered.
   * @carbon
   * @delegates EveEntity#IsInRegistry
   */
  IsInRegistry()
  {
    return EveEntity.prototype.IsInRegistry.call(this);
  }

  /**
   * Joins a component registry, leaving the previous one first.
   * Carbon: EveEntity::Register (EveEntity.cpp:59-78), inherited unchanged.
   *
   * @implemented
   * @param {EveComponentRegistry|null} registry The registry to join.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#Register
   */
  Register(registry)
  {
    return EveEntity.prototype.Register.call(this, registry);
  }

  /**
   * Leaves the given registry when it is the one this entity is in.
   * Carbon: EveEntity::UnRegister (EveEntity.cpp:82-95), inherited unchanged.
   *
   * @implemented
   * @param {EveComponentRegistry|null} registry The registry to leave.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#UnRegister
   */
  UnRegister(registry)
  {
    return EveEntity.prototype.UnRegister.call(this, registry);
  }

  /**
   * Asks the current registry to re-evaluate this entity's components.
   * Carbon: EveEntity::ReRegister (EveEntity.cpp:97-103), inherited unchanged.
   *
   * @implemented
   * @returns {void}
   * @carbon
   * @delegates EveEntity#ReRegister
   */
  ReRegister()
  {
    return EveEntity.prototype.ReRegister.call(this);
  }

  /**
   * Override point where a subclass releases the components it published; nothing by default.
   * Carbon: EveEntity::UnRegisterComponents (EveEntity.h:49), inherited unchanged.
   *
   * @implemented
   * @returns {void}
   * @carbon
   * @delegates EveEntity#UnRegisterComponents
   */
  UnRegisterComponents()
  {
    return EveEntity.prototype.UnRegisterComponents.call(this);
  }

  /**
   * The registry this entity belongs to, or null.
   * Carbon: EveEntity::GetComponentRegistry (EveEntity.cpp:105-108), inherited unchanged.
   *
   * @implemented
   * @returns {EveComponentRegistry|null} The registry.
   * @carbon
   * @delegates EveEntity#GetComponentRegistry
   */
  GetComponentRegistry()
  {
    return EveEntity.prototype.GetComponentRegistry.call(this);
  }

  /**
   * The registry slot index recorded for a component bit.
   * Carbon: EveEntity::GetComponentIndex (EveEntity.cpp:110-117), inherited unchanged.
   *
   * @implemented
   * @param {number} componentBit The component bit.
   * @returns {number|undefined} The slot index, or undefined.
   * @carbon
   * @delegates EveEntity#GetComponentIndex
   */
  GetComponentIndex(componentBit)
  {
    return EveEntity.prototype.GetComponentIndex.call(this, componentBit);
  }

  /**
   * Records the slot index a registry assigned for a component bit.
   * Carbon: EveEntity::SetComponentState (EveEntity.cpp:119-133), inherited unchanged.
   *
   * @implemented
   * @param {number} componentBit The component bit.
   * @param {number} index The slot index.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#SetComponentState
   */
  SetComponentState(componentBit, index)
  {
    return EveEntity.prototype.SetComponentState.call(this, componentBit, index);
  }

  /**
   * Drops the recorded slot index for a component bit.
   * Carbon: EveEntity::RemoveComponentState (EveEntity.cpp:135-142), inherited unchanged.
   *
   * @implemented
   * @param {number} componentBit The component bit.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#RemoveComponentState
   */
  RemoveComponentState(componentBit)
  {
    return EveEntity.prototype.RemoveComponentState.call(this, componentBit);
  }
}
