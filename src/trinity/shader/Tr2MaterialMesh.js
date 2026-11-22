// Source: trinity/trinity/Resources/Tr2MaterialRes.h
// Schema: format-carbon resources/Tr2MaterialMesh.json; maintained by Trinity.
import { exposure as be } from "#be";
import { type, meta } from "#schema";
import { IRoot } from "#blue";

/**
 * Holds the persisted material-area dictionary for one material mesh.
 *
 * Area lookup remains resource metadata; engines decide how the selected
 * material becomes backend draw state.
 */
export class Tr2MaterialMesh
{

  /** `m_areas` (Tr2MaterialRes.h): persisted dictionary of material areas. */
  areas = new Map();

}

// Declared imperatively rather than with decorators, so this module stays
// plain ESM that loads from source without a transform. The decorator
// expressions are reused verbatim, so the registered metadata is identical.
// Statics belong in `methods`: decorateMethod targets the prototype and
// would register a static as an instance field.

meta.decorateField(Tr2MaterialMesh, "areas", type.map("Tr2MaterialArea"));
be.define({
  name: "Tr2MaterialMesh",
  // Tr2MaterialRes.h:41: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  members: [
    [ be.ATTR, "areas", be.READ | be.PERSIST ]
  ]
})(Tr2MaterialMesh);
