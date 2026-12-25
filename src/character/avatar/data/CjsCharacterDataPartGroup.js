import { meta, type } from "#schema";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";
import { BlueList } from "#blue";
import { CjsCharacterDataString } from "./CjsCharacterDataString.js";

/**
 * One group of paper doll parts that cannot be worn together: definition members of which at most one is worn (on
 * with an option; `CjsAvatarRules.exclusiveParts`). The generic holds these in `exclusiveParts`; the shipped
 * defaults are `avatar/data/defaults/generic.js`.
 *
 * Ours (no Carbon counterpart): the client's paper doll is Python.
 */
@meta.define({
  name: "CjsCharacterDataPartGroup",
  members: [
    [ meta.ATTR, "members", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsCharacterDataPartGroup extends ICjsGraphRoot
{

    /** The group's definition members (`topMiddle`, `topOuter`), in order: with no earlier state, the later one stays. */
    @type.list("CjsCharacterDataString")
    members = new BlueList();

}
