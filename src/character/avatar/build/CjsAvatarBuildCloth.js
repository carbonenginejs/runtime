import { meta } from "#schema";
import { normalizeResPath } from "#utils/path";
import { TriBatchType } from "#consts/graphics";
import { Tr2ClothingActor } from "../../trinity/trinityCore/Tr2ClothingActor.js";
import { CjsCharacterClothConstructor } from "../../cloth/CjsCharacterClothConstructor.js";

/**
 * @typedef {import("../CjsAvatarDoll.js").CjsAvatarDoll} CjsAvatarDoll
 * @typedef {import("../CjsAvatarFactory.js").CjsAvatarBuildData} CjsAvatarBuildData
 * @typedef {import("../data/CjsAvatarDataBuildStep.js").CjsAvatarDataBuildStep} CjsAvatarDataBuildStep
 * @typedef {import("../../../trinity/core/mesh/Tr2Mesh.js").Tr2Mesh} Tr2Mesh
 */

/**
 * Build code for cloth: for each built garment whose model the catalogue names as cloth (`GetClothData`), a cloth
 * actor in the garment's slot that draws the named mesh skinned to the cloth's helper joints. The mesh stays in the
 * doll's model, so the morph step bakes it (with the helper weights, `CjsAvatarBuildMorph.bakeMesh`), but the model no
 * longer draws it: the actor does, through its object's `clothMeshes`, which the avatar sets from the doll's actors.
 * The actor's cloth data is built from the mesh (`dynamic:/cloth/`), which the factory has resMan prepare before the
 * build (`CjsAvatarFactory.LoadModels`). It builds its own kind only, writing into the handed doll; no part type uses
 * it: its build order step has none, and it runs after the garments and before the morph step.
 *
 * Modelled on: EveSOF (trinity/trinity/Eve/SpaceObjectFactory/EveSOF.cpp:524-4326)
 * One `Setup*` section, split into its own class.
 */
@meta.define("CjsAvatarBuildCloth")
export class CjsAvatarBuildCloth
{
  /**
   * Makes the cloth actor for each built garment whose model the catalogue names as cloth: the named mesh, shown,
   * leaves the model's draw (`display` false) and is the actor's to draw (`Tr2ClothingActor.SetMesh`), with the mesh's
   * areas' effects as the actor's (opaque, depth and depth-normal; transparent where the mesh has no opaque area), each
   * taking the bone ring option (`setupEffects`), and the actor loads its cloth data from the mesh's cloth path. The actor joins the garment's slot, which ends it with
   * the slot.
   * @param {CjsAvatarBuildData} data What the factory read for the build: the parts and the cloth rows.
   * @param {CjsAvatarDataBuildStep} step The step.
   * @param {CjsAvatarDoll} doll The doll to write into.
   * @returns {void}
   */
  static setup(data, step, doll)
  {
    for (const part of data.parts.values())
    {
      if (part.model === null) continue;
      const meshName = data.cloth[normalizeResPath(part.model.path)];
      if (meshName === undefined) continue;
      const mesh = part.model.meshes.find(candidate => candidate.name === meshName);
      if (mesh === undefined || !mesh.display) continue;
      const slot = doll.GetUpdateSlot(part.name);
      if (slot === null) continue;

      mesh.display = false;
      const actor = new Tr2ClothingActor();
      actor.name = mesh.name;
      CjsAvatarBuildCloth.setupEffects(actor, mesh);
      actor.SetMesh(mesh);
      actor.resPath = CjsCharacterClothConstructor.clothPath(mesh.name, mesh.geometryResPath);
      slot.built.push(actor);
    }
  }

  /**
   * A cloth actor's effects from its mesh's areas: the first opaque area's as `effect`, else the first transparent
   * area's with `useTransparentBatches`; the first depth area's and depth-normal area's as `depthEffect` and
   * `depthNormalEffect`. Every area's effect takes `CLOTH_JOINTS_RING`, so the V5 entries a space interior draws the
   * garment with read its helper joints from the bone ring (`CjsSpaceInteriorDynamicRenderable._UploadClothJoints`). An
   * effect without the permutation, as the interior scene's are, ignores the option, as `Tr2EffectRes.GetShader` reads
   * only the options its permutations name (Resources/Tr2EffectRes.cpp:66-113).
   * @param {Tr2ClothingActor} actor The actor.
   * @param {Tr2Mesh} mesh Its mesh.
   * @returns {void}
   */
  static setupEffects(actor, mesh)
  {
    const first = type =>
    {
      const areas = mesh.GetAreas(type);
      return areas && areas.length !== 0 ? areas[0].effect : null;
    };

    actor.effect = first(TriBatchType.TRIBATCHTYPE_OPAQUE);
    if (actor.effect === null)
    {
      actor.effect = first(TriBatchType.TRIBATCHTYPE_TRANSPARENT);
      actor.useTransparentBatches = actor.effect !== null;
    }
    actor.depthEffect = first(TriBatchType.TRIBATCHTYPE_DEPTH);
    actor.depthNormalEffect = first(TriBatchType.TRIBATCHTYPE_DEPTHNORMAL);
    for (const area of mesh.GetAllAreas())
    {
      if (area.effect !== null) area.effect.SetOption("CLOTH_JOINTS", "CLOTH_JOINTS_RING");
    }
  }

  /**
   * Updates a built doll (`CjsAvatarFactory.UpdateSlots`): each garment built again has its actor made again in its new
   * slot (`setup`); the old slot ends its old actor when the update is put in.
   * @param {CjsAvatarBuildData} data What the factory read for the update: the parts built again.
   * @param {CjsAvatarDataBuildStep} step The step.
   * @param {CjsAvatarDoll} doll The doll to update.
   * @returns {void}
   */
  static update(data, step, doll)
  {
    CjsAvatarBuildCloth.setup(data, step, doll);
  }

  /**
   * Nothing to do once an update is in (`CjsAvatarDoll.CommitUpdate`): the avatar shows the doll's actors from then on.
   * @param {CjsAvatarBuildData} data What the factory read for the update.
   * @param {CjsAvatarDataBuildStep} step The step.
   * @param {CjsAvatarDoll} doll The doll.
   * @returns {void}
   */
  static commit(data, step, doll)
  {
  }

  /**
   * The slots the step holds once an update is in: none; its actors are in the garments' slots.
   * @param {CjsAvatarBuildData} data What the factory read.
   * @param {CjsAvatarDataBuildStep} step The step.
   * @param {CjsAvatarDoll} doll The doll.
   * @returns {string[]}
   */
  static slotNames(data, step, doll)
  {
    return [];
  }
}
