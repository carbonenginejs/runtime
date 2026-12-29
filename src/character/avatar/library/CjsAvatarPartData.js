import { meta, type } from "#schema";
import { IRoot, BlueList } from "#blue";
import { CjsAvatarPartDataEntry } from "./CjsAvatarPartDataEntry.js";
import { CjsDataDouble } from "../../../global/data/CjsDataDouble.js";

/**
 * An avatar's part list: its sex, its scale, one entry per worn part and its own utility shapes. Held on the avatar and persisted with it;
 * the plan resolves it against the library (`CjsAvatarPlan.Setup`), and every edit goes through `CjsAvatarModifier`.
 * Its values are a recipe: `CjsAvatarPartData.from(values)` reads one back.
 *
 * Modelled on: EveChildPartData (trinity/trinity/Eve/SpaceObject/Children/EveChildPartData.h:13-35)
 * The persistent state of a modular object, edited only through its modifier (EveModularObjectModifier).
 */
@meta.define({
  name: "CjsAvatarPartData",
  inherit: [ IRoot ],
  members: [
    [ meta.ATTR, "sex", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "scale", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "parts", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "utilityShapes", meta.READ | meta.PERSIST ]
  ]
})
export class CjsAvatarPartData extends IRoot
{

    /** The sex it is built from (`CjsAvatarLibDataSex.name`). */
    @type.string
    sex = "";

    /** The avatar's uniform scale, written to its transform. */
    @type.float32
    scale = 1;

    /** The worn parts, one per part type. */
    @type.list("CjsAvatarPartDataEntry")
    parts = new BlueList();

    /**
     * The utility shapes it asks for itself, as a recipe's entries below the utility-shape folder do: each its modifier
     * path, lower case (`name`, `utilityshapes/pinchinnershape`), and its weight (`value`). The fitting reads them
     * before the worn parts' (`CjsAvatarPlan`).
     */
    @type.list("CjsDataDouble")
    utilityShapes = new BlueList();

    /**
     * @param {string} category A part type's name.
     * @returns {CjsAvatarPartDataEntry|null} The part worn as that part type, or null when none is.
     */
    GetPart(category)
    {
        for (let i = 0; i < this.parts.length; i++)
        {
            if (this.parts[i].category === category) return this.parts[i];
        }
        return null;
    }

}
