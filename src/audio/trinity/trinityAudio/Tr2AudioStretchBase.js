import { BeClasses } from "#exposure/registry";
// Source: trinity/trinity/Audio/Tr2AudioStretchBase.h
import { exposure as be } from "#be";
// Promoted from generated output 2026-07-18; now hand-owned by the audio
// layer. Verify against trinityAudio/Tr2AudioStretchBase.json.
import { type } from "#schema";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { ITr2DebugRenderable } from "../../../blue/interfaces/ITr2DebugRenderable.js";
import { ITr2Audio } from "../trinityAudioApi/ITr2Audio.js";
import { AudEmitter } from "../audio/AudEmitter.js";
import { AudGameObjResource } from "../audio/AudGameObjResource.js";
import { StretchAudio } from "../audio/StretchAudio.js";

/** Creates and updates the three Carbon emitters used by a Trinity audio stretch. */
@be.define({
  name: "Tr2AudioStretchBase",
  // Tr2AudioStretchBase.h:9-12: the C++ base list, in Carbon's order.
  inherit: [ IInitialize, ITr2Audio, ITr2DebugRenderable ],
  // Tr2AudioStretchBase_Blue.cpp:12-27, in Carbon's order.
  interfaces: [ IInitialize, ITr2DebugRenderable, ITr2Audio ],
  members: [
    [ be.ATTR, "sourceEmitter", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "destinationEmitter", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "stretchEmitter", be.READWRITE | be.PERSIST ]
  ]
})
export class Tr2AudioStretchBase extends IInitialize
{

  /** m_stretchEmitter (ITr2AudEmitterPtr) [READWRITE, PERSIST] */
  @type.object.ref("ITr2AudEmitter")
  stretchEmitter = null;

  /** m_destEmitter (ITr2AudEmitterPtr) [READWRITE, PERSIST] */
  @type.object.ref("ITr2AudEmitter")
  destinationEmitter = null;

  /** m_sourceEmitter (ITr2AudEmitterPtr) [READWRITE, PERSIST] */
  @type.object.ref("ITr2AudEmitter")
  sourceEmitter = null;

  /** Scratch for the emitter's front. */
  _front = new Float32Array([ 0, 1, 0 ]);

  /** Scratch for the emitter's top. */
  _top = new Float32Array([ 0, 0, 1 ]);

  /**
   * Creates and initializes Carbon's three-emitter stretch-audio bridge.
   */
  constructor()
  {
    super();
    this.Initialize();
  }

  /**
   * Carbon method Initialize: create the three standard emitters when absent.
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
      this.sourceEmitter.SetName("stretch_source_sfx");
    }
    if (!this.destinationEmitter)
    {
      this.destinationEmitter = new AudEmitter();
      this.destinationEmitter.SetName("stretch_dest_sfx");
    }
    if (!this.stretchEmitter)
    {
      this.stretchEmitter = new AudEmitter();
      this.stretchEmitter.SetName("stretch_mid_sfx");
    }
    return true;
  }

  /**
   * Carbon method Update: position endpoints and project the listener onto the beam.
   *
   * @adapted Carbon reads Tr2Renderer's view position; the device-free audio graph uses the
   *   registered audio listener position, or the source position before a listener
   *   is registered. Present listeners must supply GetPosition. Carbon Update is
   *   Tr2AudioStretchBase.cpp:38-62.
   * @carbon
   * @param {ArrayLike<number>} sourcePosition The source's world position.
   * @param {ArrayLike<number>} destPosition The destination's world position.
   */
  Update(sourcePosition, destPosition)
  {
    StretchAudio.GetStretchOrientation(sourcePosition, destPosition, this._front, this._top);
    if (this.sourceEmitter !== null) this.sourceEmitter.SetPosition(this._front, this._top, sourcePosition);
    if (this.destinationEmitter !== null) this.destinationEmitter.SetPosition(this._front, this._top, destPosition);

    if (this.stretchEmitter !== null)
    {
      const manager = AudGameObjResource.manager;
      const listener = manager === null ? null : manager.GetListener();
      const listenerPosition = listener === null ? sourcePosition : listener.GetPosition();

      this.stretchEmitter.SetPosition(
        this._front,
        this._top,
        Tr2AudioStretchBase._ProjectOntoSegment(listenerPosition, sourcePosition, destPosition));
    }
  }

  /**
   * Finds the first initialized emitter with the requested name.
   * Carbon FindEmitterByName (Tr2AudioStretchBase.cpp:64-79).
   *
   * @implemented
   * @param {string} name Emitter name.
   * @returns {ITr2AudEmitter|null} Matching emitter, or null.
   * @carbon
   */
  FindEmitterByName(name)
  {
    for (const emitter of [ this.sourceEmitter, this.destinationEmitter, this.stretchEmitter ])
    {
      if (emitter.GetName() === name)
      {
        return emitter;
      }
    }
    return null;
  }

  /**
   * Forwards supported debug options to the three nominal emitter interfaces.
   *
   * @implemented
   * @carbon
   * @param {Set<string>} options The caller-owned option set.
   */
  GetDebugOptions(options)
  {
    for (const emitter of [ this.sourceEmitter, this.destinationEmitter, this.stretchEmitter ])
    {
      const debug = BeClasses.DynamicCast(emitter, ITr2DebugRenderable);
      if (debug) debug.GetDebugOptions(options);
    }
  }

  /**
   * Forwards debug drawing to the three nominal emitter interfaces.
   *
   * @implemented
   * @carbon
   * @param {object} renderer The ITr2DebugRenderer2 to draw with.
   */
  RenderDebugInfo(renderer)
  {
    for (const emitter of [ this.sourceEmitter, this.destinationEmitter, this.stretchEmitter ])
    {
      const debug = BeClasses.DynamicCast(emitter, ITr2DebugRenderable);
      if (debug) debug.RenderDebugInfo(renderer);
    }
  }

  /**
   * Projects one point onto the finite source-to-destination segment.
   *
   * @param {ArrayLike<number>} point The point to project.
   * @param {ArrayLike<number>} source The segment's start.
   * @param {ArrayLike<number>} destination The segment's end.
   * @returns {number[]} The segment's closest point; the source when the segment is degenerate.
   */
  static _ProjectOntoSegment(point, source, destination)
  {
    const x = destination[0] - source[0];
    const y = destination[1] - source[1];
    const z = destination[2] - source[2];
    const lengthSquared = x * x + y * y + z * z;
    if (lengthSquared < 1e-6)
    {
      return [ source[0], source[1], source[2] ];
    }
    const offsetX = point[0] - source[0];
    const offsetY = point[1] - source[1];
    const offsetZ = point[2] - source[2];
    const t = Math.max(0, Math.min(1, (offsetX * x + offsetY * y + offsetZ * z) / lengthSquared));
    return [ source[0] + t * x, source[1] + t * y, source[2] + t * z ];
  }

}

