import { TriBatchType } from "#consts/graphics";
import { CjsAvatarBuildBody } from "./build/CjsAvatarBuildBody.js";

/**
 * @typedef {import("./CjsAvatarDoll.js").CjsAvatarDoll} CjsAvatarDoll
 * @typedef {import("./CjsAvatarRules.js").CjsAvatarCarrier} CjsAvatarCarrier
 * @typedef {import("./data/CjsAvatarDataGeneric.js").CjsAvatarDataGeneric} CjsAvatarDataGeneric
 * @typedef {import("../../trinity/core/mesh/Tr2Mesh.js").Tr2Mesh} Tr2Mesh
 * @typedef {import("../../trinity/core/mesh/Tr2MeshArea.js").Tr2MeshArea} Tr2MeshArea
 */

/**
 * One body carrier of a doll, as a sculpt pick reads it: the carrier as the rules show it, and its meshes in the doll.
 * @typedef {{ carrier: CjsAvatarCarrier, meshes: Tr2Mesh[] }} CjsAvatarSculptPickCarrier
 */


/**
 * What a sculpt pick draws, set just before the host's pick renders and put back just after: the sculpt regions' bare
 * skin, with everything worn hidden, so a press finds the skin under clothes and hair. The controller picks at one
 * pixel once over every region and once over each region alone, and names the region its hit is in by comparing the
 * positions (`CjsAvatarController.PickSculptZone`); then the region's zone map names the zone
 * (`CjsAvatarDataMgr.GetSculptZoneData`).
 *
 * `BeginPick` shows each mesh of the doll whose areas are a sculpt region's (the consumer group of a `sculptZoneMaps`
 * row) and hides every other; of the body carriers it shows the nude ones, whether a garment hides them or not, as
 * they draw when shown (`CjsAvatarBuildBody.showCarrier`), and hides each garment's own. Each shown mesh's decal areas
 * join its opaque areas for the pick, since the picking pass gathers only opaque batches
 * (`Tr2IntSkinnedObject::GetPickingBatches`, `Tr2IntSkinnedObject.cpp:513-528`, called with the opaque pick type) and the
 * head's skin is authored as a decal area. `EndPick` puts every list and flag back. The pick renders between the two,
 * before it yields for its read back, so nothing else draws the swapped state.
 *
 * Modelled on: EveSpaceScene::BeginView (trinity/trinity/Eve/EveSpaceScene.h:150-151)
 * With `EndView`: a state set for one render and put back after it. Ours (extensions register): Carbon has no sculpting code, and its
 * area pick (`PICK_AREA`) cannot name a skinned area: `Tr2SkinnedModel::GetBatchesForArea` commits its batches
 * (`Tr2SkinnedModel.cpp:100-101`) without the mesh and area `Tr2MeshBase::GetBatches` gives each (`Tr2MeshBase.cpp:414`). Graphene's pick-time swaps (`sculptPicking.js:230-258`; `TrinityCharacter.js:
 * 1886-1897`), moved.
 */
export class CjsAvatarSculptPick
{

    /** The class's registered name; never `Function.name`. The factory's helper, not on the graph. */
    static className = "CjsAvatarSculptPick";

    /** @type {Array<[Tr2Mesh, boolean]>} Each mesh of the picked doll and its `display` before `BeginPick`. */
    _displays = [];

    /** @type {Array<[Tr2Mesh, Tr2MeshArea[]]>} Each mesh whose decal areas `BeginPick` joined to its opaque areas, and them. */
    _joined = [];

    /**
     * Sets what a sculpt pick of a doll draws: the meshes whose areas are a sculpt region's are shown, or one region's
     * only, except a garment's own body carrier and a nude carrier's shells where they do not draw; every other mesh of
     * the doll is hidden; and each shown mesh's decal areas join its opaque areas.
     * @param {CjsAvatarDoll} doll The doll, shown.
     * @param {CjsAvatarDataGeneric} generic The generic: its `sculptZoneMaps`, and the carrier shell rule.
     * @param {CjsAvatarSculptPickCarrier[]} carriers The doll's body carriers, each with its meshes in the doll.
     * @param {string} region The one region to show, by its `sculptZoneMaps` name, or "" for every region.
     * @returns {void}
     */
    BeginPick(doll, generic, carriers, region)
    {
        const shown = new Set();
        for (const map of generic.sculptZoneMaps)
        {
            if (region !== "" && map.name !== region) continue;
            const effects = doll.consumers.get(map.consumer) ?? [];
            for (const mesh of doll.model.GetMeshes()) if (mesh.GetAllAreas().some(area => effects.includes(area.effect))) shown.add(mesh);
        }

        // A garment's own carrier is worn; a nude carrier draws as it does when shown.
        for (const { carrier, meshes } of carriers)
        {
            const shells = carrier.garment ? [] : CjsAvatarBuildBody.carrierShells(meshes, generic);
            for (const mesh of meshes)
            {
                const draws = !carrier.garment && (generic.shellsDraw || !shells.includes(mesh));
                if (!draws) shown.delete(mesh);
            }
        }

        for (const mesh of doll.model.GetMeshes())
        {
            this._displays.push([ mesh, mesh.display ]);
            mesh.display = shown.has(mesh);
        }
        for (const mesh of shown)
        {
            const decals = Array.from(mesh.GetAreas(TriBatchType.TRIBATCHTYPE_DECAL));
            for (const area of decals) mesh.AddArea(TriBatchType.TRIBATCHTYPE_OPAQUE, area);
            this._joined.push([ mesh, decals ]);
        }
    }

    /**
     * Puts back what `BeginPick` set: each joined decal area leaves the opaque areas, and each mesh takes its `display`
     * again.
     * @returns {void}
     */
    EndPick()
    {
        for (const [ mesh, decals ] of this._joined)
        {
            const areas = mesh.GetAreas(TriBatchType.TRIBATCHTYPE_OPAQUE);
            for (const area of decals) areas.Remove(areas.FindKey(area));
        }
        for (const [ mesh, display ] of this._displays) mesh.display = display;
        this._joined.length = 0;
        this._displays.length = 0;
    }

}
