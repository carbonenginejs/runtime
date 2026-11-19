import { meta, type } from "#schema";
import { INotify } from "#blue";
import { vec4 } from "#math/vec4";

/**
 * @typedef {import("./CjsAvatarDefinition.js").CjsAvatarDefinition} CjsAvatarDefinition
 */


/**
 * One part of a character's recipe: which item of its part type is chosen, and its settings. Its part type, and
 * everything that type means, comes from the part-type rules as data; this class holds no rule.
 *
 * Blue tells it of each `NOTIFY` member set through the attribute set (`OnModified`; `BluePyWrap.cpp:938-952`). It
 * then sets its own flag and its definition's bit. A direct write fires nothing. Carbon's INotify; the part is ours.
 *
 * One class serves every part type: its members are the union of today's paper doll parts' members
 * (`CjsPaperDollComponent` and the `CjsPaperDoll*` part classes) and of what a recipe entry sets. A member a part type
 * does not use stays at its default. The values are those today's character DNA holds (`CjsCharacterFactory`
 * `PART_FIELDS`), with its `colors` and `specularColors` as `color1`-`color3` and `specularColor1`-`specularColor3`,
 * and with a recipe entry's colour variation kept by name.
 */
@meta.define({
    name: "CjsAvatarPart",
    interfaces: [ INotify ],
    members: [
        [ meta.ATTR, "enabled", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "option", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "weight", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "strength", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "palette", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "secondaryPalette", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "colorVariation", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "customColors", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "color1", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "color2", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "color3", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "specularColor1", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "specularColor2", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "specularColor3", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "overridable", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "recipePath", meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "recipeVariation", meta.PERSIST | meta.NOTIFY ]
    ]
})
export class CjsAvatarPart
{

    /** @type {CjsAvatarDefinition|null} The definition this part belongs to, set by `CjsAvatarDefinition.SetPart`. */
    _definition = null;

    /** @type {boolean} Set when a `NOTIFY` member changes; cleared by the controller once it has asked for a rebuild. */
    _dirty = true;

    /**
     * Whether the part is worn. Off unless the values say so, as today's factory reads a part
     * (`CjsCharacterFactory.js:108, 215`). The archetype has no switch.
     */
    @type.boolean
    @meta.ui.description("Worn")
    enabled = false;

    /**
     * The chosen option, as today's library and the default DNA name it: a `.type`'s or an item folder's name
     * (`CjsAvatarDataMgr.optionName`), or for the archetype its folder below the sex's root. Empty for none, and for an
     * option a recipe names by folder (`recipePath`).
     */
    @type.string
    @meta.ui.description("Item")
    option = "";

    /** The part's weight: a weighted part's strength, a recipe entry's weight (`CjsPaperDollBlush.js:33-35`). */
    @type.float32
    weight = 1;

    /** The archetype's sculpt strength (`CjsPaperDollArchetype.js:52-54`). */
    @type.float32
    strength = 1;

    /** The palette whose colours the part takes: a `.color`'s `res:` path, or empty. */
    @type.string
    palette = "";

    /** The palette for colour areas 2 and 3 where the part type has one (`secondaryPalettes`): a `res:` path, or empty. */
    @type.string
    secondaryPalette = "";

    /**
     * The colour variation a recipe entry names when it gives no colours of its own: a `.color` name the part type's
     * palette rule resolves (`palettes`), or empty. Kept by name until palettes move to the catalogue.
     */
    @type.string
    colorVariation = "";

    /** Whether `color1`-`color3` win over the palette: a recipe entry gave its own colours. */
    @type.boolean
    customColors = false;

    @type.color
    color1 = vec4.fromValues(.5, .5, .5, 1);

    @type.color
    color2 = vec4.fromValues(.5, .5, .5, 1);

    @type.color
    color3 = vec4.fromValues(.5, .5, .5, 1);

    /** The specular colour of area 1, given with a recipe entry's own colours; W is the gloss. */
    @type.color
    specularColor1 = vec4.fromValues(.5, .5, .5, 1);

    @type.color
    specularColor2 = vec4.fromValues(.5, .5, .5, 1);

    @type.color
    specularColor3 = vec4.fromValues(.5, .5, .5, 1);

    /**
     * Whether the user may switch the part off; the sex's default DNA sets it false for its underwear
     * (`CjsPaperDollComponent.js:52-59`). A recipe entry over a part that is not overridable does not apply.
     */
    @type.boolean
    overridable = true;

    /**
     * The part folder below the sex's root that a recipe names when no `.type` presets its entry, or empty
     * (`CjsPaperDollComponent.js:61-67`). Persisted, not exposed to an editor: a recipe sets it; it is not a choice.
     */
    @type.string
    recipePath = "";

    /** The variation `recipePath` names, or empty for the folder itself (`CjsPaperDollComponent.js:69-71`). */
    @type.string
    recipeVariation = "";

    /**
     * Blue's notify: a `NOTIFY` member changed. Sets this part's flag and its definition's bit.
     * Layer 3.
     * @param {*} value The member that changed.
     * @returns {boolean} True when the change is this part's.
     */
    OnModified(value)
    {
        return false;
    }

    /**
     * Whether this part changed since the controller last read it.
     * Layer 3.
     * @returns {boolean}
     */
    IsDirty()
    {
        return this._dirty;
    }

    /**
     * Clears the flag once the controller has asked for the rebuild.
     * Layer 3.
     * @returns {void}
     */
    ClearDirty()
    {
    }

}
