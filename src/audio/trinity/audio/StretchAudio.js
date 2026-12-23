import { BeClasses } from "#exposure/registry";
import { exposure as be } from "#be";
import { ITr2DebugRenderable } from "../../../blue/interfaces/ITr2DebugRenderable.js";
// Source: audio/src/Components/StretchAudio.h + StretchAudio.cpp
import { IInitialize } from "#exposure/interfaces/IInitialize";
// Hand-owned since 2026-07-18 (behavior port); the generator skips this file.
// Verify against audio/StretchAudio.json.
import { type } from "#schema";
import * as CcpLog from "#logging";
import { vec3 } from "#math/vec3";
import { IStretchAudio } from "../trinityAudioApi/IStretchAudio.js";
import { AudEmitter } from "./AudEmitter.js";
import { AudGameObjResource } from "./AudGameObjResource.js";

/** Positions source, destination, and stretch emitters along one beam segment, with the listener projected onto that segment. */
@be.define({
  name: "StretchAudio",
  // StretchAudio.h:19-22: the C++ base list, in Carbon's order.
  inherit: [ IStretchAudio, IInitialize, ITr2DebugRenderable ],
  // StretchAudio_Blue.cpp:12-60, in Carbon's order.
  interfaces: [ IInitialize, ITr2DebugRenderable, IStretchAudio ],
  members: [
    [ be.ATTR, "sourceEmitter", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "destinationEmitter", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "stretchEmitter", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "outburstEvent", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "impactEvent", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "stretchEvent", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "shotMissedEvent", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "SetShotMissed", be.WRAP ]
  ]
})
export class StretchAudio extends IStretchAudio
{

  /** m_stretchEmitter (AudEmitterPtr) [READWRITE, PERSIST] */
  @type.object.ref("AudEmitter")
  stretchEmitter = null;

  /** m_destEmitter (AudEmitterPtr) [READWRITE, PERSIST] */
  @type.object.ref("AudEmitter")
  destinationEmitter = null;

  /** m_sourceEmitter (AudEmitterPtr) [READWRITE, PERSIST] */
  @type.object.ref("AudEmitter")
  sourceEmitter = null;

  /** m_impactEvent (std::wstring) [READWRITE, PERSIST] */
  @type.wstring
  impactEvent = "";

  /** m_outburstEvent (std::wstring) [READWRITE, PERSIST] */
  @type.wstring
  outburstEvent = "";

  /** m_stretchEvent (std::wstring) [READWRITE, PERSIST] */
  @type.wstring
  stretchEvent = "";

  /** m_shotMissedEvent (std::wstring) [READWRITE, PERSIST] */
  @type.wstring
  shotMissedEvent = "";

  /** @carbon */
  _shotMissed = false;

  /** @carbon */
  _listener = null;

  /** Scratch for the emitter's front. */
  _front = vec3.fromValues(0, 1, 0);

  /** Scratch for the emitter's top. */
  _top = vec3.fromValues(0, 0, 1);

  /**
   * Carbon: StretchAudio::StretchAudio (audio/src/Components/StretchAudio.cpp:35-43): the event names empty, then
   * Initialize creates the three named emitters. A reader that then sets the persisted emitters releases these.
   */
  constructor()
  {
    super();
    this.Initialize();
  }

  /**
   * Carbon method Initialize: create the three named emitters when absent.
   *
   * @implemented
   * @carbon
   * @returns {boolean} True.
   */
  Initialize()
  {
    if (!this.sourceEmitter)
    {
      this.sourceEmitter = new AudEmitter();
      this.sourceEmitter.Initialize__WithParameters("stretch_source_sfx", "", [0, 0, 0]);
    }
    if (!this.destinationEmitter)
    {
      this.destinationEmitter = new AudEmitter();
      this.destinationEmitter.Initialize__WithParameters("stretch_dest_sfx", "", [0, 0, 0]);
    }
    if (!this.stretchEmitter)
    {
      this.stretchEmitter = new AudEmitter();
      this.stretchEmitter.Initialize__WithParameters("stretch_mid_sfx", "", [0, 0, 0]);
    }
    return true;
  }

  /**
   * Carbon method Start: outburst on source, impact on dest, (shot-missed then) stretch on mid.
   *
   * @implemented
   * @carbon
   */
  Start()
  {
    if (this.sourceEmitter !== null) this.sourceEmitter.SendEvent(this.outburstEvent);
    if (this.destinationEmitter !== null) this.destinationEmitter.SendEvent(this.impactEvent);
    if (this.stretchEmitter !== null)
    {
      if (this._shotMissed)
      {
        this.stretchEmitter.SendEvent(this.shotMissedEvent);
      }
      this.stretchEmitter.SendEvent(this.stretchEvent);
    }
  }

  /**
   * Carbon method Stop: StopAll on each emitter.
   *
   * @implemented
   * @carbon
   */
  Stop()
  {
    if (this.sourceEmitter !== null) this.sourceEmitter.StopAll();
    if (this.destinationEmitter !== null) this.destinationEmitter.StopAll();
    if (this.stretchEmitter !== null) this.stretchEmitter.StopAll();
  }

  /**
   * Stops the three emitters' sounds.
   *
   * Carbon: ~StretchAudio (audio/src/Components/StretchAudio.cpp:45-48).
   * @returns {void}
   */
  _Destructor()
  {
    this.Stop();
  }

  /**
   * Carbon method Update: position source/dest, project the listener onto the segment for the mid emitter. Events fire only in Start/Stop.
   *
   * @implemented
   * @carbon
   * @param {ArrayLike<number>} sourcePosition The source's world position.
   * @param {ArrayLike<number>} destPosition The destination's world position.
   */
  Update(sourcePosition, destPosition)
  {
    if (AudGameObjResource.manager === null || !AudGameObjResource.manager.enabled)
    {
      return;
    }
    StretchAudio.GetStretchOrientation(sourcePosition, destPosition, this._front, this._top);
    if (this.sourceEmitter !== null) this.sourceEmitter.SetPosition(this._front, this._top, sourcePosition);
    if (this.destinationEmitter !== null) this.destinationEmitter.SetPosition(this._front, this._top, destPosition);
    if (this.stretchEmitter !== null)
    {
      this.stretchEmitter.SetPosition(
        this._front,
        this._top,
        this.ProjectListenerOntoSegment(sourcePosition, destPosition));
    }
  }

  /**
   * Derives a stable beam orientation from source to destination. The top axis
   * prefers +Z, falling back to +Y when the segment is parallel to it.
   *
   * @param {ArrayLike<number>} sourcePosition The source's world position.
   * @param {ArrayLike<number>} destPosition The destination's world position.
   * @param {Float32Array} front Receives the unit direction from source to destination.
   * @param {Float32Array} top Receives the unit top axis.
   */
  static GetStretchOrientation(sourcePosition, destPosition, front, top)
  {
    const segmentX = destPosition[0] - sourcePosition[0];
    const segmentY = destPosition[1] - sourcePosition[1];
    const segmentZ = destPosition[2] - sourcePosition[2];
    const lengthSquared = segmentX * segmentX + segmentY * segmentY + segmentZ * segmentZ;
    if (lengthSquared < 1e-6)
    {
      vec3.set(front, 0, 1, 0);
      vec3.set(top, 0, 0, 1);
      return;
    }

    const inverseLength = 1 / Math.sqrt(lengthSquared);
    vec3.set(
      front,
      segmentX * inverseLength,
      segmentY * inverseLength,
      segmentZ * inverseLength);

    let preferredDot = front[2];
    vec3.set(
      top,
      -front[0] * preferredDot,
      -front[1] * preferredDot,
      1 - front[2] * preferredDot);
    let topLengthSquared = vec3.squaredLength(top);
    if (topLengthSquared < 1e-6)
    {
      preferredDot = front[1];
      vec3.set(
        top,
        -front[0] * preferredDot,
        1 - front[1] * preferredDot,
        -front[2] * preferredDot);
      topLengthSquared = vec3.squaredLength(top);
    }

    vec3.scale(top, top, 1 / Math.sqrt(topLengthSquared));
  }

  // t = dot(L-S, D-S) / |D-S|^2 clamped to [0,1]; degenerate segment
  // (|D-S|^2 < 1e-6) returns the source; no listener returns (0,0,0).
  /**
   * Carbon method ProjectListenerOntoSegment.
   *
   * @implemented
   * @carbon
   * @param {ArrayLike<number>} sourcePosition The source's world position.
   * @param {ArrayLike<number>} destPosition The destination's world position.
   * @returns {number[]} The segment's closest point to the listener; the source for a degenerate segment, or [0, 0, 0]
   *   with no listener.
   */
  ProjectListenerOntoSegment(sourcePosition, destPosition)
  {
    if (!this._listener)
    {
      this._listener = AudGameObjResource.manager.GetListener();
      if (this._listener === null)
      {
        CcpLog.CCP_LOGERR("No listener found for StretchAudio, cannot position stretch emitter.");
        return [0, 0, 0];
      }
    }
    const listenerPosition = this._listener.GetPosition();
    const segX = destPosition[0] - sourcePosition[0];
    const segY = destPosition[1] - sourcePosition[1];
    const segZ = destPosition[2] - sourcePosition[2];
    const segmentLengthSquared = segX * segX + segY * segY + segZ * segZ;
    if (segmentLengthSquared < 1e-6)
    {
      return [sourcePosition[0], sourcePosition[1], sourcePosition[2]];
    }
    const toListenerX = listenerPosition[0] - sourcePosition[0];
    const toListenerY = listenerPosition[1] - sourcePosition[1];
    const toListenerZ = listenerPosition[2] - sourcePosition[2];
    let t = (toListenerX * segX + toListenerY * segY + toListenerZ * segZ) / segmentLengthSquared;
    t = Math.max(0, Math.min(t, 1));
    return [sourcePosition[0] + t * segX, sourcePosition[1] + t * segY, sourcePosition[2] + t * segZ];
  }

  /**
   * Carbon method SetShotMissed.
   *
   * @implemented
   * @param {boolean} missed Whether the shot missed; Start then posts `shotMissedEvent` before `stretchEvent`.
   */
  SetShotMissed(missed)
  {
    this._shotMissed = !!missed;
  }

  /**
   * Carbon method FindEmitterByName: source, then dest, then stretch; first name match or null.
   *
   * @implemented
   * @carbon
   * @param {string} name The emitter's name.
   * @returns {?AudEmitter} The first emitter with the name, or null.
   */
  FindEmitterByName(name)
  {
    for (const emitter of [this.sourceEmitter, this.destinationEmitter, this.stretchEmitter])
    {
      if (emitter && emitter.GetName() === name)
      {
        return emitter;
      }
    }
    return null;
  }

  /**
   * Carbon: StretchAudio::GetDebugOptions (audio/src/Components/StretchAudio.cpp:139-153;
   * StretchAudio.h:46). Asks the source, destination and stretch emitters, in that
   * order, for their debug options; an emitter that is unset or does not implement
   * ITr2DebugRenderable is skipped (each is a `dynamic_cast`).
   *
   * @implemented
   * @param {Set<string>} options The caller-owned option set.
   * @carbon
   */
  GetDebugOptions(options)
  {
    for (const emitter of [ this.sourceEmitter, this.destinationEmitter, this.stretchEmitter ])
    {
      const renderable = BeClasses.DynamicCast(emitter, ITr2DebugRenderable);
      if (renderable) renderable.GetDebugOptions(options);
    }
  }

  /**
   * Carbon: StretchAudio::RenderDebugInfo (audio/src/Components/StretchAudio.cpp:155-169;
   * StretchAudio.h:47). Draws the source, destination and stretch emitters' debug info,
   * in that order, skipping an emitter that is unset or not ITr2DebugRenderable.
   *
   * @implemented
   * @param {object} renderer The ITr2DebugRenderer2 to draw with.
   * @carbon
   */
  RenderDebugInfo(renderer)
  {
    for (const emitter of [ this.sourceEmitter, this.destinationEmitter, this.stretchEmitter ])
    {
      const renderable = BeClasses.DynamicCast(emitter, ITr2DebugRenderable);
      if (renderable) renderable.RenderDebugInfo(renderer);
    }
  }

}
