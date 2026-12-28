// Source: trinity/trinity/Resources/Tr2MaterialRes.h
// Source: trinity/trinity/Resources/Tr2MaterialRes.cpp
// Source: trinity/trinity/Resources/Tr2MaterialRes_Blue.cpp
import { exposure as be } from "#be";
import { type } from "#schema";
import { IRoot, BlueDict } from "#blue";

/**
 * One mesh of a material record: its material areas by name.
 *
 * Carbon: Tr2MaterialMesh (trinity/trinity/Resources/Tr2MaterialRes.h:41-51)
 */
@be.define({
  name: "Tr2MaterialMesh",
  // Tr2MaterialRes.h:41: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // Tr2MaterialRes_Blue.cpp:20-26; MAP_INTERFACE( IRoot ) and ( Tr2MaterialMesh ) are the implicit entries.
  members: [
    [ be.ATTR, "areas", be.READ | be.PERSIST ]
  ]
})
export class Tr2MaterialMesh extends IRoot
{
  /**
   * `m_areas`: the material areas by name, a `Tr2MaterialAreaDict` the mesh holds (PARENTLOCK, Tr2MaterialRes.cpp:7-10).
   * @type {BlueDict}
   */
  @type.object.embed("IBlueDict")
  areas = new BlueDict();
}
