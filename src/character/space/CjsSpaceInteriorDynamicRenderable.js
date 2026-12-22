import { meta, type } from "#schema";
import { TriBatchType } from "#consts/graphics";
import { ITr2Renderable } from "../../trinity/core/ITr2Renderable.js";
import { ITr2Pickable } from "../../trinity/core/ITr2Pickable.js";
import { TriRenderBatchAccumulator } from "../../trinity/core/batch/TriRenderBatch/TriRenderBatchAccumulator.js";

/** The technique the space depth pass draws (EveSpaceScene's depth pass renders its lists with "Depth"). */
const DEPTH_TECHNIQUE = "Depth";

/**
 * The renderable `CjsSpaceInterior` hands the space scene for one dynamic (an avatar) it holds, as `EveSwarm` hands
 * the scene one `EveSwarmRenderable` per member rather than the members (EveSwarm.cpp:916-926, :1000-1014). It draws
 * the dynamic through the dynamic's own batches and per-object data, so the avatar, doll and slot are untouched.
 *
 * It adds one thing the dynamic does not do itself: each character's transparent batches are committed in the
 * reverse of the order the dynamic commits them, the legacy Incarna order `Tr2InteriorScene::RenderFullForward`
 * restores (Tr2InteriorScene.cpp:609-632). There the scene reverses each run of equal-depth alpha batches in its
 * accumulator; one character's transparent batches all share one depth (`Tr2IntSkinnedObject::GetBatches` computes
 * it per object), so the run is that character's list, and the holder's renderable reverses it here.
 *
 * One addition is our own (`_CommitDepthTechniqueTransparents`): the depth list also takes the transparent areas
 * whose effect has a Depth technique, so hair's solid pixels write depth in space, where Carbon's interior writes it
 * in its colour pass.
 *
 * Ours: Carbon has no interior in space.
 *
 * Modelled on: EveSwarmRenderable (trinity/trinity/Eve/SpaceObject/EveSwarm.h:19-95)
 */
@meta.define({
  name: "CjsSpaceInteriorDynamicRenderable",
  inherit: [ ITr2Renderable, ITr2Pickable ],
  interfaces: [ ITr2Renderable, ITr2Pickable ],
  members: []
})
export class CjsSpaceInteriorDynamicRenderable extends ITr2Renderable
{

  /** The dynamic it draws, as `EveSwarmRenderable::m_mesh` is the mesh it draws (EveSwarm.h:78). */
  @type.object.ref("ITr2InteriorDynamic")
  dynamic = null;

  /**
   * Binds the dynamic it draws; null unbinds it. Modelled on: EveSwarmRenderable::InitializeRenderable
   * (EveSwarm.cpp:109-113).
   *
   * @param {ITr2InteriorDynamic|null} dynamic The dynamic.
   * @returns {void}
   */
  InitializeRenderable(dynamic)
  {
    this.dynamic = dynamic;
  }

  /**
   * Commits the dynamic's batches of one type; transparent ones in reverse commit order, the Incarna order
   * (Tr2InteriorScene.cpp:609-632). Modelled on: EveSwarmRenderable::GetBatches (EveSwarm.cpp:35-52), which also
   * orders only its transparent batches.
   *
   * @param {TriRenderBatchAccumulator} batches The accumulator.
   * @param {string} batchType A TriBatchType.
   * @param {object|null} perObjectData The dynamic's per-object data.
   * @param {number} [reason] A Tr2RenderReason.
   * @returns {void}
   */
  GetBatches(batches, batchType, perObjectData, reason)
  {
    if (batchType !== TriBatchType.TRIBATCHTYPE_TRANSPARENT)
    {
      this.dynamic.GetBatches(batches, batchType, perObjectData, reason);
      // Ours: the depth list also takes the transparent areas that have a Depth technique.
      if (batchType === TriBatchType.TRIBATCHTYPE_DEPTH) this._CommitDepthTechniqueTransparents(batches, perObjectData, reason);
      return;
    }

    const { accumulator_0 } = CjsSpaceInteriorDynamicRenderable.scratch;
    this.dynamic.GetBatches(accumulator_0, batchType, perObjectData, reason);
    const list = accumulator_0.GetBatches();
    for (let i = list.length - 1; i >= 0; i--) batches.Commit(list[i]);
    accumulator_0.Clear();
  }

  /**
   * Commits the dynamic's transparent batches whose effect has a Depth technique into the depth list, so the space
   * depth pass, which draws that technique, writes the depth of their solid pixels: detailed hair's Depth clips where
   * its Main pass 0 keeps, so the later colour passes test against the hair's own solid layer. Batches without the
   * technique are not committed.
   *
   * @adapted ours, no Carbon counterpart: Carbon's interior writes that depth in its colour pass; space holds it read-only there.
   * @param {TriRenderBatchAccumulator} batches The depth accumulator.
   * @param {object|null} perObjectData The dynamic's per-object data.
   * @param {number} [reason] A Tr2RenderReason.
   * @returns {void}
   */
  _CommitDepthTechniqueTransparents(batches, perObjectData, reason)
  {
    const { accumulator_0 } = CjsSpaceInteriorDynamicRenderable.scratch;
    this.dynamic.GetBatches(accumulator_0, TriBatchType.TRIBATCHTYPE_TRANSPARENT, perObjectData, reason);
    const list = accumulator_0.GetBatches();
    for (let i = 0; i < list.length; i++)
    {
      if (list[i].shader.GetTechniqueIndex(DEPTH_TECHNIQUE) >= 0) batches.Commit(list[i]);
    }
    accumulator_0.Clear();
  }

  /**
   * The dynamic's per-object data. Modelled on: EveSwarmRenderable::GetPerObjectData (EveSwarm.cpp:61-71).
   *
   * @param {TriRenderBatchAccumulator} accumulator The accumulator that leases it.
   * @returns {object|null}
   */
  GetPerObjectData(accumulator)
  {
    return this.dynamic.GetPerObjectData(accumulator);
  }

  /**
   * Whether the dynamic has transparent batches. Modelled on: EveSwarmRenderable::HasTransparentBatches
   * (EveSwarm.cpp:99-107).
   *
   * @returns {boolean}
   */
  HasTransparentBatches()
  {
    return this.dynamic.HasTransparentBatches();
  }

  /**
   * The dynamic's sort value. Modelled on: EveSwarmRenderable::GetSortValue (EveSwarm.cpp:54-59).
   *
   * @returns {number}
   */
  GetSortValue()
  {
    return this.dynamic.GetSortValue();
  }

  /**
   * The pick identity: the dynamic's, as `EveSwarmRenderable::GetID` reports its owner (EveSwarm.cpp:205-212).
   *
   * @param {number} areaId The picked area.
   * @returns {object} The picked object.
   */
  GetID(areaId)
  {
    return this.dynamic.GetID(areaId);
  }

  /**
   * The dynamic's picking batches. Modelled on: EveSwarmRenderable::GetPickingBatches (EveSwarm.cpp:215-230).
   *
   * @param {TriRenderBatchAccumulator} batches The accumulator.
   * @param {number} pickTypes Tr2PickType bits.
   * @param {object|null} perObjectData The dynamic's per-object data.
   * @returns {void}
   */
  GetPickingBatches(batches, pickTypes, perObjectData)
  {
    this.dynamic.GetPickingBatches(batches, pickTypes, perObjectData);
  }

  /** Scratch: the accumulator a character's transparent batches are gathered in before the reversed commit. */
  static scratch = {
    accumulator_0: new TriRenderBatchAccumulator()
  };
}
