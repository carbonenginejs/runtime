import { meta, type } from "#schema";
import { GetResources } from "#blue";
import { TriBatchType } from "#consts/graphics";
import { vec4 } from "#math/vec4";
import { CjsGraph } from "../../global/graph/CjsGraph.js";
import { Tr2MeshArea } from "../../trinity/core/mesh/Tr2MeshArea.js";
import { Tr2Effect } from "../../trinity/shader/Tr2Effect.js";

/**
 * @typedef {import("./CjsAvatarDoll.js").CjsAvatarDoll} CjsAvatarDoll
 * @typedef {import("./data/CjsAvatarDataGeneric.js").CjsAvatarDataGeneric} CjsAvatarDataGeneric
 * @typedef {import("../../trinity/core/mesh/Tr2Mesh.js").Tr2Mesh} Tr2Mesh
 * @typedef {import("../../blue/resman/BlueAsyncRes.js").BlueAsyncRes} BlueAsyncRes
 */


/**
 * The sculpt zone highlight: while shown, the areas of one sculpt region of a doll draw a second time, with the
 * region's highlight effect, lighting the zone under the pointer and a ring around the pressed point.
 *
 * It holds one effect per region (`transparentEffects`, in the generic's `sculptZoneMaps` order), each the generic's
 * `sculptOverlayEffect` with the region's zone map and its pattern for the avatar's sex bound, and the generic's
 * `sculptOverlayParameters` over its authored values. `Show` adds a copy of each of the region's areas, drawn with the region's effect, to its
 * mesh's transparent areas, and `Hide` removes them, as `EveSpaceObject2::AddOverlayEffect` and `RemoveOverlayEffect`
 * add and remove an overlay (`EveSpaceObject2.cpp:3318-3335`). A region's areas are those whose effect is in its
 * consumer group (`CjsAvatarDoll.consumers`), so the copies follow the doll as built. The copies are transparent areas
 * of the mesh, so a later rig bind rebinds them with the others (`Tr2MeshBase::BindToRig`, `Tr2MeshBase.cpp:198-208`).
 *
 * The highlight draws as the shipped effect authors it, through everything in front of it (ZFUNC ALWAYS, all tiers):
 * respecting depth would change the shipped content, and is not done.
 *
 * Modelled on: EveMeshOverlayEffect (trinity/trinity/Eve/SpaceObject/Attachments/EveMeshOverlayEffect.h:32-102)
 * Its batches (`EveMeshOverlayEffect.cpp:292-364`): its effect list for transparent batches, realized as area copies,
 * because a skinned area draws with its own joint palette (`Tr2SkinnedModel.cpp:55-95`), which an overlay's merged area
 * blocks on per-object data cannot carry, and the interior scene draws no additive list
 * (`Tr2InteriorScene.cpp:1148-1151`). The other batch lists, `display`,
 * `name`, the curve set and the controllers have no consumer and are not taken. Ours (extensions register): Carbon
 * has no sculpting code; Graphene's highlight (`sculptPicking.js:278-343`), moved.
 */
@meta.define({
    name: "CjsAvatarSculptOverlay",
    capabilities: [ "destruct" ]
})
export class CjsAvatarSculptOverlay
{

    /** @type {Tr2Effect[]} Each region's highlight effect, in the generic's `sculptZoneMaps` order. */
    @type.list("Tr2Effect")
    transparentEffects = [];

    /**
     * @type {Map<string, { effect: Tr2Effect, consumer: string }>} Each region's effect and the consumer group whose
     *   areas it covers, by region name.
     */
    _regions = new Map();

    /** @type {string} The zone parameter `Show` writes (the generic's `sculptZoneParameter`). */
    _zoneParameter = "";

    /** @type {string} The position parameter `Show` writes (the generic's `sculptPositionParameter`). */
    _positionParameter = "";

    /** @type {Array<[Tr2Mesh, Tr2MeshArea[]]>} Each mesh `Show` added copies to, and the copies. */
    _added = [];

    /** The area lists `Show` copies, in `CollectOverlayAreaBlocks`'s order (`EveMeshOverlayEffect.cpp:303-305`). */
    static copiedBatchTypes = [ TriBatchType.TRIBATCHTYPE_OPAQUE, TriBatchType.TRIBATCHTYPE_TRANSPARENT, TriBatchType.TRIBATCHTYPE_DECAL ];

    /** Reused by `Show` and `KeepAlive`. */
    static scratch = { vec4_0: vec4.create(), array_0: [] };

    /**
     * Makes each region's effect from the generic: the `sculptOverlayEffect`, the region's zone map bound to
     * `sculptZoneMapParameter` and its pattern for the sex (`CjsAvatarDataMgr.GetSculptData`, the generic's
     * `sculptPattern`) to `sculptPatternParameter`, then each of the `sculptOverlayParameters`. resMan loads the
     * effect; its copies draw once it is good.
     *
     * Ours: Graphene's per-region effect (`sculptPicking.js:284-296`), its literals now the generic's.
     * @param {CjsAvatarDataGeneric} generic The generic.
     * @param {{ regions: Array<{ name: string, pattern: string }> }} sculpt The sculpt zones for the avatar's sex
     *   (`CjsAvatarDataMgr.GetSculptData`): each region's pattern, by its name.
     * @returns {void}
     */
    Setup(generic, sculpt)
    {
        this._zoneParameter = generic.sculptZoneParameter;
        this._positionParameter = generic.sculptPositionParameter;

        for (const map of generic.sculptZoneMaps)
        {
            const effect = new Tr2Effect();
            effect.SetEffectPathName(generic.sculptOverlayEffect);
            effect.SetResourceTexture2D(generic.sculptZoneMapParameter, map.zoneMap);
            effect.SetResourceTexture2D(generic.sculptPatternParameter, sculpt.regions.find(region => region.name === map.name).pattern);
            for (const parameter of generic.sculptOverlayParameters) effect.SetParameter__Vector4(parameter.name, parameter.value);

            this.transparentEffects.push(effect);
            this._regions.set(map.name, { effect, consumer: map.consumer });
        }
    }

    /**
     * Shows one zone of a region of a doll, pressed at a point: first `Hide`; then the region's effect takes the zone's
     * value / 255 as its zone parameter's w and the point as its position parameter's x, y and z, every other component
     * keeping the effect's value (`sculptOverlayParameters`, else the authored one, which the effect's first `Show`
     * populates, `Tr2Effect::PopulateParameters`, `Tr2Effect.cpp:938-1065`); then each mesh of the doll's model takes a
     * copy of each of its opaque, transparent and decal areas whose effect is in the region's consumer group, the area
     * blocks an overlay's transparent batches cover (`CollectOverlayAreaBlocks`, `EveMeshOverlayEffect.cpp:303-305`), in
     * its transparent areas. Every such mesh takes copies, whatever vertex inputs it carries: an input the effect reads and
     * the mesh lacks is fed by the backend, as Carbon's dx11 layout feeds one (`Tr2VertexLayoutALDx11.cpp:174-205`).
     *
     * A copy is Carbon's `Tr2MeshArea::operator=` (`Tr2MeshArea.cpp:36-50`, `CopyFrom`) with the region's effect, then
     * the source's joint count and mapping, which `operator=` resets and `Tr2MeshBase::BindToRig` writes to every area
     * of the mesh (`Tr2MeshBase.cpp:204-205`): the copy stays on its source's mesh, skinned as its source is.
     *
     * @adapted the overlay's batches become area copies: a skinned area draws with its own joint palette, which a merged
     *   area block cannot carry (`Tr2SkinnedModel.cpp:55-95`).
     * @param {CjsAvatarDoll} doll The doll, shown.
     * @param {string} region The region's name (`head`, `body`), as the generic's `sculptZoneMaps` name it.
     * @param {number} zone The zone's value (`CjsAvatarDataMgr.GetSculptZoneData`).
     * @param {ArrayLike<number>} position The pressed point, in world space.
     * @returns {boolean} False, and nothing shown, while the region's effect is not good.
     * @throws {Error} For a region the generic does not name, or an effect that declares no visible zone or position
     *   parameter.
     */
    Show(doll, region, zone, position)
    {
        this.Hide();

        const entry = this._regions.get(region);
        if (entry === undefined) throw new Error("Sculpt overlay: no sculpt region " + region);
        const { effect, consumer } = entry;
        if (!effect.IsGood()) return false;

        // The zone and the point, over the effect's other values.
        if (effect.FindParameterByName(this._zoneParameter) === null) effect.PopulateParameters();
        const { vec4_0 } = CjsAvatarSculptOverlay.scratch;
        vec4.copy(vec4_0, CjsAvatarSculptOverlay.getParameter(effect, this._zoneParameter).value);
        vec4_0[3] = zone / 255;
        effect.SetParameter__Vector4(this._zoneParameter, vec4_0);
        vec4.copy(vec4_0, CjsAvatarSculptOverlay.getParameter(effect, this._positionParameter).value);
        vec4_0[0] = position[0];
        vec4_0[1] = position[1];
        vec4_0[2] = position[2];
        effect.SetParameter__Vector4(this._positionParameter, vec4_0);

        // The copies, on each mesh that has areas of the region.
        const effects = doll.consumers.get(consumer) ?? [];
        for (const mesh of doll.model.GetMeshes())
        {
            const copies = [];
            for (const type of CjsAvatarSculptOverlay.copiedBatchTypes)
            {
                for (const area of mesh.GetAreas(type))
                {
                    if (!effects.includes(area.effect)) continue;
                    const copy = new Tr2MeshArea().CopyFrom(area);
                    copy.SetMaterial(effect);
                    copy.SetJointCount(area.GetJointCount());
                    copy.SetJointMappingAnimRig(area.GetJointMappingAnimRig());
                    copies.push(copy);
                }
            }
            if (copies.length === 0) continue;

            for (const copy of copies) mesh.AddArea(TriBatchType.TRIBATCHTYPE_TRANSPARENT, copy);
            this._added.push([ mesh, copies ]);
        }
        return true;
    }

    /**
     * Removes every copy `Show` added, each from its mesh's transparent areas where it still is
     * (`EveSpaceObject2::RemoveOverlayEffect`, `EveSpaceObject2.cpp:3327-3335`).
     *
     * Ours: Graphene's `HideOverlay` (`sculptPicking.js:332-343`).
     * @returns {void}
     */
    Hide()
    {
        for (const [ mesh, copies ] of this._added)
        {
            const areas = mesh.GetAreas(TriBatchType.TRIBATCHTYPE_TRANSPARENT);
            for (const copy of copies)
            {
                const index = areas.FindKey(copy);
                if (index >= 0) areas.Remove(index);
            }
        }
        this._added.length = 0;
    }

    /**
     * Keeps the effects and what they bind alive while nothing draws them: each resource `GetResources(this)` reaches
     * gets `KeepAlive()`, as `CjsAvatarDoll.KeepAlive` renews what a held doll reaches. The avatar calls it each frame
     * on the overlay it holds, so a press after a long wait finds the effects good.
     *
     * Transient until the graph's keep-alive walk exists (graph plan § 5 item 13).
     * @returns {void}
     */
    KeepAlive()
    {
        const { array_0 } = CjsAvatarSculptOverlay.scratch;
        GetResources(this, array_0);
        for (let i = 0; i < array_0.length; i++) array_0[i].KeepAlive();
        array_0.length = 0;
    }

    /**
     * An effect's dynamic parameter of a name.
     * @param {Tr2Effect} effect The effect.
     * @param {string} name The parameter's name.
     * @returns {import("../../trinity/shader/parameter/Tr2Vector4Parameter.js").Tr2Vector4Parameter}
     * @throws {Error} For an effect that has none of the name.
     */
    static getParameter(effect, name)
    {
        const parameter = effect.FindParameterByName(name);
        if (parameter === null) throw new Error("Sculpt overlay: the effect " + effect.effectFilePath + " has no parameter " + name);
        return parameter;
    }

    /**
     * Ends this overlay, once: its OnDestruct. Thin public entry; the overlay does not extend the graph root.
     * @param {*} [options] Handed to OnDestruct unchanged.
     * @returns {boolean} True if it ran; false on a second call.
     */
    Destruct(options)
    {
        return CjsGraph.destruct(this, options);
    }

    /**
     * What graph `Destruct` does for the overlay: `Hide`, then ends each effect. The overlay is ours, so its teardown is
     * `OnDestruct`, not a ported `_Destructor` (source-style.md § Teardown hooks).
     * @param {object} [options] The graph's destruct options; unused.
     * @returns {boolean} True: nothing here refuses.
     */
    OnDestruct(options)
    {
        this.Hide();
        for (const effect of this.transparentEffects) effect.Destruct();
        this.transparentEffects.length = 0;
        this._regions.clear();
        return true;
    }

}
