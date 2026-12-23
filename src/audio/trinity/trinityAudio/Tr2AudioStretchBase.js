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

/** The front and top every emitter is given (Tr2AudioStretchBase.cpp:40). */
const FRONT = new Float32Array([ 0, 1, 0 ]);
const TOP = new Float32Array([ 0, 0, 1 ]);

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
   * Carbon method Update (Tr2AudioStretchBase.cpp:38-62): places the source and destination emitters at the ends and
   * the stretch emitter between them, following the camera while it is between, every emitter facing a fixed front
   * (0,1,0) and top (0,0,1).
   *
   * Fix (Tr2AudioStretchBase.cpp:56-59; Carbon known defect CE-388): Carbon clamps the camera's offset along the beam
   * only to the beam's length, not to its start, and keeps it when `Dot( dp, dest + offset ) > 0`, the offset point's
   * world position, so with the camera behind the source the emitter goes behind it or stays at it by where the beam
   * is in the world. The test here asks the offset itself, so behind the source the emitter stays at the source.
   *
   * @adapted fixes CE-388 (the offset is tested, not its world position); the audio listener's position stands in for
   *   Tr2Renderer::GetViewPosition (cpp:53), as the audio layer does not import trinity; the source's position before a
   *   listener is registered
   * @carbon
   * @param {ArrayLike<number>} sourcePosition The source's world position.
   * @param {ArrayLike<number>} destPosition The destination's world position.
   */
  Update(sourcePosition, destPosition)
  {
    if (this.sourceEmitter !== null) this.sourceEmitter.SetPosition(FRONT, TOP, sourcePosition);
    if (this.destinationEmitter !== null) this.destinationEmitter.SetPosition(FRONT, TOP, destPosition);

    if (this.stretchEmitter !== null)
    {
      const manager = AudGameObjResource.manager;
      const listener = manager === null ? null : manager.GetListener();
      const cameraPos = listener === null ? sourcePosition : listener.GetPosition();

      // offset = Dot( sp, dp ) / Dot( dp, dp ) * dp, then ClampLength( offset, Length( dp ) ); a zero-length beam gives
      // NaN, which the test below refuses, as Carbon's float arithmetic does.
      const dp = [ destPosition[0] - sourcePosition[0], destPosition[1] - sourcePosition[1], destPosition[2] - sourcePosition[2] ];
      const sp = [ cameraPos[0] - sourcePosition[0], cameraPos[1] - sourcePosition[1], cameraPos[2] - sourcePosition[2] ];
      const dpLength = Math.sqrt(dp[0] * dp[0] + dp[1] * dp[1] + dp[2] * dp[2]);
      const scale = (sp[0] * dp[0] + sp[1] * dp[1] + sp[2] * dp[2]) / (dp[0] * dp[0] + dp[1] * dp[1] + dp[2] * dp[2]);
      let offset = [ scale * dp[0], scale * dp[1], scale * dp[2] ];
      const offsetLength = Math.sqrt(offset[0] * offset[0] + offset[1] * offset[1] + offset[2] * offset[2]);
      if (!(offsetLength <= dpLength)) offset = offset.map(value => value / offsetLength * dpLength);

      const moved = [ sourcePosition[0] + offset[0], sourcePosition[1] + offset[1], sourcePosition[2] + offset[2] ];
      const dest = dp[0] * offset[0] + dp[1] * offset[1] + dp[2] * offset[2] > 0 ? moved : [ sourcePosition[0], sourcePosition[1], sourcePosition[2] ];
      this.stretchEmitter.SetPosition(FRONT, TOP, dest);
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

}

