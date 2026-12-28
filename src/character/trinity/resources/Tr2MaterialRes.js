// Source: trinity/trinity/Resources/Tr2MaterialRes.h
// Source: trinity/trinity/Resources/Tr2MaterialRes.cpp
// Source: trinity/trinity/Resources/Tr2MaterialRes_Blue.cpp
import { exposure as be } from "#be";
import { type } from "#schema";
import { IRoot, BlueDict } from "#blue";

/**
 * A placeable's material record: its name and its material meshes by name, as each `_materials.black` holds.
 *
 * Carbon: Tr2MaterialRes (trinity/trinity/Resources/Tr2MaterialRes.h:61-73)
 */
@be.define({
  name: "Tr2MaterialRes",
  // Tr2MaterialRes.h:61: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // Tr2MaterialRes_Blue.cpp:8-15, in Carbon's order; MAP_INTERFACE( IRoot ) and ( Tr2MaterialRes ) are the implicit entries.
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "meshes", be.READ | be.PERSIST ]
  ]
})
export class Tr2MaterialRes extends IRoot
{
  /**
   * `m_name`: the material's name.
   * @type {string}
   */
  @type.string
  name = "";

  /**
   * `m_meshes`: the material meshes by name, a `Tr2MaterialMeshDict` the record holds (PARENTLOCK, Tr2MaterialRes.cpp:19-22).
   * @type {BlueDict}
   */
  @type.object.embed("IBlueDict")
  meshes = new BlueDict();
}
