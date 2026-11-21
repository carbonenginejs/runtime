import { meta, type } from "#schema";
import { INotify, IsMatch } from "#blue";
import { vec4 } from "#math/vec4";

/**
 * @typedef {import("./CjsAvatarDefinition.js").CjsAvatarDefinition} CjsAvatarDefinition
 */


/**
 * One part of a character's recipe: which item of its part type is chosen, and its settings. Its part type, and
 * everything that type means, comes from the part-type rules as data; this class holds no rule.
 *
 * Blue tells it of each `NOTIFY` member set through the attribute set (`OnModified`; `BluePyWrap.cpp:938-952`), and
 * `CjsGraph.commitValues` of a member written directly. It acts by member, as `EveBoosterSet2::OnModified` does
 * (`EveBoosterSet2.cpp:660-686`): a value its layers draw (the colours, the specular colours and the weight) sets its
 * values flag; every other member sets its rebuild flag. Either sets its definition's bit. A direct write with no
 * commit fires nothing. Carbon's INotify; the part is ours.
 *
 * A commit applies on the next frame: its controller reads the definition's bit in its per-frame pass
 * (`CjsAvatarController.Update`), so the output a value feeds composes one frame after that. Committing a rebuild
 * member (or every member, a commit with no names) runs the avatar factory's `UpdateSlots` on that frame without
 * loading records first, as `CjsAvatarController._SetPartValues` does: the records it names must be loaded already. The
 * controller's async doors are the way to make an edit that loads.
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
        [ meta.ATTR, "customColorsKept", meta.READWRITE ],
        [ meta.ATTR, "color1", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "color2", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "color3", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "specularColor1", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "specularColor2", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "specularColor3", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "overridable", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "tuck", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "sculpt", meta.READWRITE | meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "recipePath", meta.PERSIST | meta.NOTIFY ],
        [ meta.ATTR, "recipeVariation", meta.PERSIST | meta.NOTIFY ]
    ]
})
export class CjsAvatarPart
{

    /** @type {CjsAvatarDefinition|null} The definition this part belongs to, set by `CjsAvatarDefinition.SetPart`. */
    _definition = null;

    /**
     * @type {boolean} Set when a `NOTIFY` member other than a value changes; cleared by the controller once it has
     *   asked for a rebuild.
     */
    _dirty = true;

    /**
     * @type {boolean} Set when a value its layers draw changes (`OnModified`); cleared with the rebuild flag. Beside
     *   the rebuild flag as `Tr2Material` marks its constants apart from its textures: `MarkConstantBuffersDirty`
     *   (`Tr2Material.cpp:335-360`) for a value, `ResourceChanged` (`Tr2Material.cpp:321-333`) for what it binds.
     */
    _valuesDirty = false;

    /**
     * Whether the part is worn. Off unless the values say so, as today's factory reads a part
     * (`CjsCharacterFactory.js:108, 215`). The archetype has no switch.
     */
    @type.boolean
    @meta.ui({
      description: "Worn"
    })
    enabled = false;

    /**
     * The chosen option, as today's library and the default DNA name it: a `.type`'s or an item folder's name
     * (`CjsAvatarDataMgr.optionName`), or for the archetype its folder below the sex's root. Empty for none, and for an
     * option a recipe names by folder (`recipePath`).
     */
    @type.string
    @meta.ui({
      description: "Item"
    })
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

    /**
     * Whether `color1`-`color3` and their specular colours hold the part's own colours while a palette draws: a palette
     * edit that turned its own colours off keeps them, and choosing custom colours again gives them back
     * (`CjsAvatarController.SetCustomColors`). Editor state, held with the part and not saved: no rule reads it.
     */
    @type.boolean
    customColorsKept = false;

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
     * The tuck state: an index into the versions of the dependant mesh a garment lists, 0 being the dependant as
     * authored (`CjsPaperDollTopMiddle.js:13-16, 62-65`). The generic's mesh dependants name it as their owner's state
     * member (`CjsAvatarRules.meshDependantStates`). A recipe entry's tuck flag is not carried, as today's reader does not.
     */
    @type.int32
    @meta.ui({
      description: "Tucking"
    })
    tuck = 0;

    /**
     * The archetype's sculpt: a weight per morph, by its name in lower case, the spelling the bake keys by
     * (`cheeksupper_rightshape`), laid over the sex's default morphs and the fitting (`CjsAvatarBuildMorph.namedWeights`,
     * which compares the names as they are); set through the controller's `SetSculpt`, which reads a caller's names in
     * lower case. Only the weights set on this character, as today's save keeps them
     * (`CjsPaperDollArchetype._sculpt` and `GetSculptEdits`, `CjsPaperDollArchetype.js:35, 152-158`; Graphene
     * `TrinityCharacter.js:2632` saves them as `values.sculpt.weights` and :2689-2695 restores them).
     * @type {Map<string, number>}
     */
    @type.map("float32")
    sculpt = new Map();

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
     * Blue's notify: a `NOTIFY` member changed, set through the attribute set or committed. A value its layers draw
     * marks the part's values changed (`SetValuesDirty`): the colours and specular colours, which its layers draw in
     * when they are its own, and the weight, a weighted part type's layers' strength; their layers take them without a
     * rebuild. Every other member marks the part dirty (`SetDirty`), as a sprite does for any member
     * (`Tr2SpriteObjectBase::OnModified`, `Tr2SpriteObject.cpp:124-128`). The members are matched by name, as
     * `EveBoosterSet2::OnModified` matches its colour members (`EveBoosterSet2.cpp:660-686`).
     * @param {string} value The member that changed.
     * @returns {boolean} True: the change is taken.
     */
    OnModified(value)
    {
        if (IsMatch(value, "color1") || IsMatch(value, "color2") || IsMatch(value, "color3")
            || IsMatch(value, "specularColor1") || IsMatch(value, "specularColor2") || IsMatch(value, "specularColor3")
            || IsMatch(value, "weight"))
        {
            this.SetValuesDirty();
        }
        else this.SetDirty();
        return true;
    }

    /**
     * Sets this part's flag and tells its definition, which sets its bit (`Tr2SpriteObjectBase::SetDirty`,
     * `Tr2SpriteObject.cpp:45-52`).
     * @returns {void}
     */
    SetDirty()
    {
        this._dirty = true;
        if (this._definition)
        {
            this._definition.SetChildDirty(this);
        }
    }

    /**
     * Sets this part's values flag and tells its definition, which sets its bit, as `SetDirty` does for the rebuild
     * flag (`Tr2SpriteObjectBase::SetDirty`, `Tr2SpriteObject.cpp:45-52`).
     * @returns {void}
     */
    SetValuesDirty()
    {
        this._valuesDirty = true;
        if (this._definition !== null)
        {
            this._definition.SetChildDirty(this);
        }
    }

    /**
     * Whether this part needs a rebuild since the controller last read it: a member other than a value changed.
     * @returns {boolean}
     */
    IsDirty()
    {
        return this._dirty;
    }

    /**
     * Whether a value its layers draw changed since the controller last read it (`SetValuesDirty`).
     * @returns {boolean}
     */
    IsValuesDirty()
    {
        return this._valuesDirty;
    }

    /**
     * Clears both flags once the controller has asked for the rebuild or the values, as a sprite clears its own after
     * it rebuilds (`Tr2Sprite2d.cpp:135`): a rebuild reads the values too.
     * @returns {void}
     */
    ClearDirty()
    {
        this._dirty = false;
        this._valuesDirty = false;
    }

}
