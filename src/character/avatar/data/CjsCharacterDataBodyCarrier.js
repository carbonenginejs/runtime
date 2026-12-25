import { meta, type } from "#schema";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";
import { BlueList } from "#blue";
import { CjsCharacterDataString } from "./CjsCharacterDataString.js";

/**
 * One nude body carrier: a part every character wears under its garments, drawn while nothing covers or replaces it
 * (`CjsAvatarDataMgr.GetBodyCarrierData`). The generic holds these in `bodyCarriers`; the shipped defaults
 * are `avatar/data/defaults/generic.js`.
 *
 * Ours (no Carbon counterpart): the client's paper doll is Python.
 */
@meta.define({
  name: "CjsCharacterDataBodyCarrier",
  members: [
    [ meta.ATTR, "path", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "dependants", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsCharacterDataBodyCarrier extends ICjsGraphRoot
{

    /** The part's folder below the sex's paper doll root (`topinner/torso_nude`). */
    @type.string
    path = "";

    /** The dependant categories whose dependants its metadata names as its own carriers (the torso's sleeves). */
    @type.list("CjsCharacterDataString")
    dependants = new BlueList();

}
