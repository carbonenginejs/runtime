import { meta, type } from "#schema";
import { IRoot, BlueList } from "#blue";
import { CjsAvatarLibDataSex } from "./CjsAvatarLibDataSex.js";
import { CjsAvatarLibDataColorSet } from "./CjsAvatarLibDataColorSet.js";
import { CjsAvatarLibDataGeneric } from "./CjsAvatarLibDataGeneric.js";
import { CjsAvatarLibDataPattern } from "./CjsAvatarLibDataPattern.js";

/**
 * The character library: one record per sex, and the generic, the colour sets and the patterns both share. Inert; the data manager installs it
 * (`CjsAvatarLibDataMgr.SetData`), and its `GetValues()` JSON is the ready-made supply mode's document.
 *
 * Modelled on: EveSOFData (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:2398-2420)
 * The root catalogue of named records.
 */
@meta.define({
  name: "CjsAvatarLibData",
  inherit: [ IRoot ],
  members: [
    [ meta.ATTR, "female", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "male", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "generic", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "colorSets", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "patterns", meta.READ | meta.PERSIST ]
  ]
})
export class CjsAvatarLibData extends IRoot
{

    /** The female library, or null when the library has none. */
    @type.object.ref("CjsAvatarLibDataSex")
    female = null;

    /** The male library, or null when the library has none. */
    @type.object.ref("CjsAvatarLibDataSex")
    male = null;

    /** The generic both sexes share, or null when the library has none. */
    @type.object.ref("CjsAvatarLibDataGeneric")
    generic = null;

    /** The colour sets, keyed by name. */
    @type.list("CjsAvatarLibDataColorSet")
    colorSets = new BlueList();

    /** The patterns, keyed by name. */
    @type.list("CjsAvatarLibDataPattern")
    patterns = new BlueList();

}
