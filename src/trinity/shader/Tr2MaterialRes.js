// Source: trinity/trinity/Resources/Tr2MaterialRes.h
// Schema: format-carbon resources/Tr2MaterialRes.json; maintained by Trinity.
import { exposure as be } from "#be";
import { type, meta } from "#schema";
import { IRoot } from "#blue";

/**
 * Root persisted material record containing its authored name and material
 * mesh dictionary.
 *
 * It owns the serializable material description, not device shaders,
 * descriptor bindings, or pipelines.
 */
export class Tr2MaterialRes
{

  /** `m_meshes` (Tr2MaterialRes.h:72): persisted dictionary of material meshes. */
  meshes = new Map();

  /** Authored material name. */
  name = "";

}

// Declared imperatively rather than with decorators, so this module stays
// plain ESM that loads from source without a transform. The decorator
// expressions are reused verbatim, so the registered metadata is identical.
// Statics belong in `methods`: decorateMethod targets the prototype and
// would register a static as an instance field.

meta.decorateField(Tr2MaterialRes, "meshes", type.map("Tr2MaterialMesh"));
meta.decorateField(Tr2MaterialRes, "name", type.string);
be.define({
  name: "Tr2MaterialRes",
  // Tr2MaterialRes.h:61: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  members: [
    [ be.ATTR, "meshes", be.READ | be.PERSIST ],
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ]
  ]
})(Tr2MaterialRes);
