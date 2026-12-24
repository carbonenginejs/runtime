import { meta, type } from "#schema";
import { IRoot } from "#blue";

/** One string in a list: lists hold objects, not plain values (EveSOFDataGenericString, EveSOFData.h:63-76). */
@meta.define({
    name: "CjsAvatarNextDataString",
    inherit: [ IRoot ],
    members: [
        [ meta.ATTR, "str", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarNextDataString extends IRoot
{
    /** The string. */
    @type.string
    str = "";
}
