import { meta } from "#schema";

/**
 * @typedef {import("./CjsAvatarDefinition.js").CjsAvatarDefinition} CjsAvatarDefinition
 * @typedef {import("./CjsAvatarDoll.js").CjsAvatarDoll} CjsAvatarDoll
 * @typedef {import("./data/CjsAvatarDataMgr.js").CjsAvatarDataMgr} CjsAvatarDataMgr
 */


/**
 * The avatar factory: a thin entry that turns a definition into a doll. It runs the paper doll rules, then each
 * build class in the order the part-type rules give, and each writes its part type's slot in the handed doll. It
 * builds real objects with resources held by path, keeps nothing it creates, and is the only reader of catalogue
 * data.
 *
 * Modelled on: `EveSOF::BuildFromDNA` calling its `Setup*` sections; `BuildChild` and
 * `SetupTurretMaterialFrom*` write into a handed object (`EveSOF.h:56, 62-64`); `EveSOF` holds its data manager
 * (`EveSOF.h:165`). The sections are split into build classes, found by the name in each part type's rules.
 */
@meta.define("CjsAvatarFactory")
export class CjsAvatarFactory
{

    /** @type {CjsAvatarDataMgr|null} The catalogue, handed in; nothing else holds it. */
    _dataMgr = null;

    /**
     * Builds every part type of the definition into an empty doll. The records must already be loaded.
     * Layer 8.
     * @param {CjsAvatarDefinition} definition The character's definition.
     * @param {CjsAvatarDoll} doll The doll to fill.
     * @returns {void}
     */
    BuildFromDefinition(definition, doll)
    {
    }

    /**
     * Rebuilds the named part types' slots in a doll in place.
     * Layer 10.
     * @param {CjsAvatarDefinition} definition The character's definition.
     * @param {CjsAvatarDoll} doll The doll to update.
     * @param {string[]} partTypes The part types whose slots changed.
     * @returns {void}
     */
    UpdateSlots(definition, doll, partTypes)
    {
    }

}
