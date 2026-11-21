import { Tr2Effect } from "../../trinity/shader/Tr2Effect.js";

/**
 * @typedef {import("./data/CjsAvatarDataGeneric.js").CjsAvatarDataGeneric} CjsAvatarDataGeneric
 * @typedef {import("../trinity/interior/Tr2InteriorScene.js").Tr2InteriorScene} Tr2InteriorScene
 */

/**
 * A backdrop's placement: its fit and wrap, by the names the generic's `backdropFits` and `backdropWraps` give, the
 * image centre's offset in screen widths and heights, its scale after fitting, and the colour, RGBA, shown outside
 * the image in border mode.
 * @typedef {{ fit: string, wrap: string, offset: ArrayLike<number>, scale: ArrayLike<number>, color: ArrayLike<number> }}
 *   CjsAvatarBackdropPlacement
 */


/**
 * One of the character creator's backgrounds drawn behind an interior scene's characters, through Carbon's own hook:
 * `Tr2InteriorScene.backgroundEffect`, which the scene draws as a camera-space screen quad before its geometry
 * (`Tr2InteriorScene.cpp:648-651`). The effect, the values it is made with, its parameter names, the fit and wrap
 * modes and the placement a call that names none takes are the generic's (`Setup`); nothing here names content.
 *
 * It holds the effect it last set and the scene it set it on: `Show` ends that effect as it sets another or none, and
 * leaves alone a background effect the scene had from elsewhere. The controller holds one
 * (`CjsAvatarController.SetBackdrop`), which the avatar factory makes (`CjsAvatarFactory.CreateBackdrop`).
 *
 * Ours (extensions register): the backdrops are UI textures, and no shipped interior scene authors a background
 * effect; the 2D background-image effect is in the register's interior entry (`backgroundimageinterior.fx`). The old
 * `CjsCharacterBackdrops.apply` and `SetPlacement` (`application/CjsCharacterBackdrops.js:56-122`), moved, its tables
 * now the generic's; it kept the effect per scene in a weak map, this keeps the one it set.
 */
export class CjsAvatarBackdrop
{

    /** The class's registered name; never `Function.name`. Not on the graph. */
    static className = "CjsAvatarBackdrop";

    /** @type {CjsAvatarDataGeneric|null} The generic whose backdrop values it applies (`Setup`). */
    _generic = null;

    /** @type {Tr2Effect|null} The effect `Show` last set, or null. */
    _effect = null;

    /** @type {Tr2InteriorScene|null} The scene `Show` set `_effect` on, or null. */
    _scene = null;

    /**
     * Takes the generic whose `backdropEffect`, `backdropParameters`, parameter names, `backdropFits`,
     * `backdropWraps` and default placement it applies.
     * @param {CjsAvatarDataGeneric} generic The generic.
     * @returns {void}
     */
    Setup(generic)
    {
        this._generic = generic;
    }

    /**
     * Draws a backdrop behind a scene, or none. A placement is checked first (`_ReadPlacement`); then the effect this
     * set before is taken off its scene, where it still is that scene's background effect, and ended. For none, the
     * scene's background effect is cleared, so it shows its clear colour. Else a new effect: the generic's
     * `backdropEffect`, each of its `backdropParameters`, the texture bound to its `backdropMapParameter`; it becomes
     * the scene's background effect and is placed (`SetPlacement`).
     *
     * Ours: the old `CjsCharacterBackdrops.apply` (`application/CjsCharacterBackdrops.js:66-88`).
     * @param {Tr2InteriorScene} scene The scene.
     * @param {string} path The backdrop's texture `res:` path (`CjsAvatarDataMgr.GetBackdropData`), or "" for none.
     * @param {Partial<CjsAvatarBackdropPlacement>} [placement={}] The placement; see `SetPlacement`.
     * @returns {Tr2Effect|null} The effect set, or null for none.
     * @throws {TypeError} For a fit or wrap the generic does not name.
     */
    Show(scene, path, placement = {})
    {
        if (path !== "") this._ReadPlacement(placement);

        const previous = this._effect;
        if (previous !== null)
        {
            if (this._scene.backgroundEffect === previous) this._scene.backgroundEffect = null;
            this._effect = null;
            this._scene = null;
            previous.Destruct();
        }

        if (path === "")
        {
            scene.backgroundEffect = null;
            return null;
        }

        const generic = this._generic;
        const effect = new Tr2Effect();
        effect.SetEffectPathName(generic.backdropEffect);
        for (const parameter of generic.backdropParameters) effect.SetParameter__Vector4(parameter.name, parameter.value);
        effect.SetResourceTexture2D(generic.backdropMapParameter, path);

        scene.backgroundEffect = effect;
        this._effect = effect;
        this._scene = scene;
        this.SetPlacement(placement);
        return effect;
    }

    /**
     * Places the backdrop `Show` set; does nothing while it shows none. A value the placement leaves out takes the
     * generic's (`backdropFit`, `backdropWrap`, `backdropOffset`, `backdropScale`, `backdropColor`), so each call
     * describes the whole placement: the offset and scale go to the `backdropPlacementParameter` (x, y and z, w), the
     * fit's and wrap's values to the `backdropSettingsParameter` (x, y), the colour to the `backdropColorParameter`.
     *
     * Ours: the old `CjsCharacterBackdrops.SetPlacement` (`application/CjsCharacterBackdrops.js:103-112`).
     * @param {Partial<CjsAvatarBackdropPlacement>} [placement={}] The placement.
     * @returns {Tr2Effect|null} The effect, or null while none shows.
     * @throws {TypeError} For a fit or wrap the generic does not name.
     */
    SetPlacement(placement = {})
    {
        const { fit, wrap, offset, scale, color } = this._ReadPlacement(placement);
        const effect = this._effect;
        if (effect === null) return null;

        const generic = this._generic;
        effect.SetParameter__Vector4(generic.backdropPlacementParameter, [ offset[0], offset[1], scale[0], scale[1] ]);
        effect.SetParameter__Vector4(generic.backdropSettingsParameter, [ fit, wrap, 0, 0 ]);
        effect.SetParameter__Vector4(generic.backdropColorParameter, color);
        return effect;
    }

    /**
     * A placement with the generic's values where it leaves one out, its fit and wrap as the values the effect takes.
     *
     * Ours: the old `CjsCharacterBackdrops._check` (`application/CjsCharacterBackdrops.js:119-124`).
     * @param {Partial<CjsAvatarBackdropPlacement>} placement The placement.
     * @returns {{ fit: number, wrap: number, offset: ArrayLike<number>, scale: ArrayLike<number>, color: ArrayLike<number> }}
     * @throws {TypeError} For a fit or wrap the generic does not name.
     */
    _ReadPlacement(placement)
    {
        const generic = this._generic;
        const {
            fit = generic.backdropFit, wrap = generic.backdropWrap, offset = generic.backdropOffset, scale = generic.backdropScale,
            color = generic.backdropColor
        } = placement;

        const fitMode = generic.backdropFits.find(entry => entry.name === fit);
        if (fitMode === undefined) throw new TypeError("Backdrop fit must be one of " + generic.backdropFits.map(entry => entry.name).join(", ") + ", not " + fit);
        const wrapMode = generic.backdropWraps.find(entry => entry.name === wrap);
        if (wrapMode === undefined) throw new TypeError("Backdrop wrap must be one of " + generic.backdropWraps.map(entry => entry.name).join(", ") + ", not " + wrap);

        return { fit: fitMode.value, wrap: wrapMode.value, offset, scale, color };
    }

}
