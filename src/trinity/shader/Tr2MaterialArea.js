// Source: trinity/trinity/Resources/Tr2MaterialRes.h
// Schema: format-carbon resources/Tr2MaterialArea.json; maintained by Trinity.
import { exposure as be } from "#be";
import { CjsSchema, type } from "#schema";
import { IRoot } from "#blue";

/**
 * Associates one material-area metatype with its persisted parameter store.
 *
 * The record describes resource data and does not own shader bindings or
 * backend material realization.
 */
export class Tr2MaterialArea
{

  /** Persisted material parameter-store reference. */
  material = null;

  /** Authored material-area metatype. */
  metatype = "";

}

// Declared imperatively rather than with decorators, so this module stays
// plain ESM that loads from source without a transform. The decorator
// expressions are reused verbatim, so the registered metadata is identical.
// Statics belong in `methods`: decorateMethod targets the prototype and
// would register a static as an instance field.

CjsSchema.decorateField(Tr2MaterialArea, "material", type.object.ref("Tr2MaterialParameterStore"));
CjsSchema.decorateField(Tr2MaterialArea, "metatype", type.string);
be.define({
  name: "Tr2MaterialArea",
  inherit: [ IRoot ],
  members: [
    [ be.ATTR, "material", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "metatype", be.READWRITE | be.PERSIST ]
  ]
})(Tr2MaterialArea);
