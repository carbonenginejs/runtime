import { meta, type } from "#schema";
import { BlueList } from "#blue";
import { CjsAvatarNextDataString } from "./CjsAvatarNextDataString.js";

/** One nude body carrier: a part every character wears under its garments, drawn while nothing covers or replaces it. */
@meta.define({
    name: "CjsAvatarNextDataBodyCarrier",
    members: [
        [ meta.ATTR, "path", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "dependants", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarNextDataBodyCarrier
{
    /** The part's folder below the sex's paper doll root (`topinner/torso_nude`). */
    @type.string
    path = "";

    /** The dependant categories whose dependants its metadata names as its own carriers (the torso's sleeves). */
    @type.list("CjsAvatarNextDataString")
    dependants = new BlueList();
}
