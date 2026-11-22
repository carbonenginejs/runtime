// Source: trinity/trinity/Eve/EveParticleDragForce.h
// Source: trinity/trinity/Eve/EveParticleDragForce_Blue.cpp
import { exposure as be } from "#be";
import { Tr2ParticleDragForce } from "../../../particle/force/Tr2ParticleDragForce.js";


/**
 * Blue alias of Tr2ParticleDragForce - Carbon registers the Eve name with
 * zero attributes of its own and chains the whole exposure to the Tr2 class.
 */
@be.define({
  name: "EveParticleDragForce",
  // EveParticleDragForce.h:18: the C++ base list, in Carbon's order.
  inherit: [ Tr2ParticleDragForce ],
  // EveParticleDragForce_Blue.cpp:10-12, in Carbon's order.
  members: [],
  chainTo: Tr2ParticleDragForce
})
export class EveParticleDragForce extends Tr2ParticleDragForce
{
}
