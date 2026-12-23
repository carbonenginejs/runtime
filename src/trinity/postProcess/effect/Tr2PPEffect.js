import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/PostProcess/Effects/Tr2PPEffect.h
// Promoted to hand-maintained source 2026-07-23 (Carbon-verified property shell; schema postProcess/Tr2PPEffect.json.).
import { type } from "#schema";
import { blue } from "#blue";
import { Quality } from "../../generated/postProcess/enums.js";

/** Provides the shared display gate for a post-process effect. */
@be.define({
  name: "Tr2PPEffect",
  // Tr2PPEffect.h:22-23: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  members: [
    [ be.ATTR, "display", be.READWRITE | be.NOTIFY ]
  ]
})
export class Tr2PPEffect extends IRoot
{

  /** m_display (bool) [READWRITE, NOTIFY] */
  @type.boolean
  display = true;

  /**
   * Carbon Tr2PPEffect::IsActive - the base activity gate.
   *
   * @returns {boolean} The display flag.
   * @carbon
   */
  IsActive()
  {
    return this.display;
  }

}

// PostProcess::Quality (Tr2PPEffect.h:9), registered where Carbon registers it
// (Tr2PPEffect_Blue.cpp:13). The chooser omits COUNT.
