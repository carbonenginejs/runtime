// Source: trinity/trinity/Resources/Tr2MaterialRes.h
// Source: trinity/trinity/Resources/Tr2MaterialRes_Blue.cpp
import { exposure as be } from "#be";
import { type } from "#schema";
import { IRoot } from "#blue";

/**
 * An area of a mesh: the metamaterial it renders with and the parameter store that overrides it.
 *
 * Carbon: Tr2MaterialArea (trinity/trinity/Resources/Tr2MaterialRes.h:19-33)
 */
@be.define({
  name: "Tr2MaterialArea",
  // Tr2MaterialRes.h:19: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // Tr2MaterialRes_Blue.cpp:31-42, in Carbon's order; MAP_INTERFACE( IRoot ) and ( Tr2MaterialArea ) are the implicit entries.
  members: [
    [ be.ATTR, "metatype", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "material", be.READWRITE | be.PERSIST ]
  ]
})
export class Tr2MaterialArea extends IRoot
{
  /**
   * `m_metaType` (exposed as `metatype`): the name of the metamaterial this area renders with.
   * @type {string}
   */
  @type.string
  metatype = "";

  /**
   * `m_material`: the parameter store holding this area's overrides.
   * @type {import("./Tr2MaterialParameterStore.js").Tr2MaterialParameterStore|null}
   */
  @type.object.ref("Tr2MaterialParameterStore")
  material = null;
}
