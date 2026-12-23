
import { exposure as be } from "#be";
import { IInitialize } from "#exposure/interfaces/IInitialize";
// Source: trinity/trinity/Tr2PostProcess.h
// Source: trinity/trinity/Tr2PostProcess.cpp
import { type } from "#schema";
import { BlueList } from "#blue";
import { Tr2Effect } from "../shader/Tr2Effect.js";


/**
 * Post-process described as a flat ordered list of Tr2Effect stages, in contrast
 * to Tr2PostProcess2's named effect slots.
 */
@be.define({
  name: "Tr2PostProcess",
  // Tr2PostProcess.h:13: the C++ base list, in Carbon's order.
  inherit: [ IInitialize ],
  // Tr2PostProcess_Blue.cpp:10-14, in Carbon's order.
  members: [
    [ be.ATTR, "stages", be.READ | be.PERSIST ]
  ]
})
export class Tr2PostProcess extends IInitialize
{
  /** m_stages (PTr2EffectVector) [READ, PERSIST] */
  @type.list("Tr2Effect")
  stages = new BlueList();

  /**
   * Accepts the authored stage graph; Carbon performs no additional setup.
   *
   * @implemented
   * @returns {boolean} Always true.
   * @carbon
   */
  Initialize()
  {
    return true;
  }

}
