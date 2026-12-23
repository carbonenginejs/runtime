// Source: trinity/trinity/Audio/Tr2AudioStretchAuto.h
import { exposure as be } from "#be";
// Promoted from generated output 2026-07-18; now hand-owned by the audio
// layer. Verify against trinityAudio/Tr2AudioStretchAuto.json.
import { type } from "#schema";
import { ITr2Audio } from "../trinityAudioApi/ITr2Audio.js";
import { Tr2AudioStretchBase } from "./Tr2AudioStretchBase.js";

/** Adds authored impact, outburst, and stretch event triggers to a three-emitter audio stretch. */
@be.define({
  name: "Tr2AudioStretchAuto",
  // Tr2AudioStretchAuto.h:8-9: the C++ base list, in Carbon's order.
  inherit: [ Tr2AudioStretchBase ],
  interfaces: [ Tr2AudioStretchBase, ITr2Audio ],
  members: [
    [ be.ATTR, "sourceEmitter", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "destinationEmitter", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "stretchEmitter", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "outburstEvent", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "impactEvent", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "stretchEvent", be.READWRITE | be.PERSIST ]
  ]
})
export class Tr2AudioStretchAuto extends Tr2AudioStretchBase
{

  /** m_impactEvent (std::wstring) [READWRITE, PERSIST] */
  @type.wstring
  impactEvent = "";

  /** m_outburstEvent (std::wstring) [READWRITE, PERSIST] */
  @type.wstring
  outburstEvent = "";

  /** m_stretchEvent (std::wstring) [READWRITE, PERSIST] */
  @type.wstring
  stretchEvent = "";

  /**
   * Carbon method TriggerOutburstEvent.
   *
   * @implemented
   * @carbon
   * @returns {number} The playing ID, or 0 with no source emitter or when the event was not played.
   */
  TriggerOutburstEvent()
  {
    return this.sourceEmitter !== null ? this.sourceEmitter.SendEvent(this.outburstEvent) : 0;
  }

  /**
   * Carbon method TriggerImpactEvent.
   *
   * @implemented
   * @carbon
   * @returns {number} The playing ID, or 0 with no destination emitter or when the event was not played.
   */
  TriggerImpactEvent()
  {
    return this.destinationEmitter !== null ? this.destinationEmitter.SendEvent(this.impactEvent) : 0;
  }

  /**
   * Carbon method TriggerStretchEvent.
   *
   * @implemented
   * @carbon
   * @returns {number} The playing ID, or 0 with no stretch emitter or when the event was not played.
   */
  TriggerStretchEvent()
  {
    return this.stretchEmitter !== null ? this.stretchEmitter.SendEvent(this.stretchEvent) : 0;
  }

}

