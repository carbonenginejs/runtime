import { IRoot } from "#exposure/IRoot";
import { meta, SettingApplies, SettingCategory } from "#schema";
import { CjsCharacterClothSolver } from "./CjsCharacterClothSolver.js";

/**
 * The cloth simulation of one interior scene, or of one space interior (`CjsSpaceInterior`): its holder makes one, hands
 * it to each dynamic that enters, and runs it each frame. A cloth actor's garment enters it when the actor makes the
 * garment (`Tr2ClothingActor.AddToApexScene`) and leaves it when the actor lets the garment go. Its `PostUpdate`, after the dynamics have handed their actors the
 * pose, steps each garment with the CPU solver (`clothSolver` `cpu`), or leaves it on its targets (`off`), and computes
 * its helper joints; a garment whose actor teleported starts again on its targets. Its `PreRender`, before the interior
 * scene's passes, does nothing on the CPU, and a space interior does not call it.
 *
 * Its Carbon counterpart is `Tr2ApexScene`, removed with APEX in trinity dbc510a98 (`Apex/Tr2ApexScene.h:21-136`,
 * `.cpp` at dbc510a98~1): `Tr2InteriorScene` made one and called its `PostUpdate` and `PreRender` at the same points
 * (`Interior/Tr2InteriorScene.cpp:174-178, 395-398, 415-418` at dbc510a98~1). Carbon's took one variable step through
 * APEX, which held its actors; the solvers here are ours. Carbon's parallel mode (`PreUpdate`, `PostRender`) and the LOD
 * resource budget it was handed are not ported.
 */
@meta.define({
  name: "CjsCharacterClothScene",
  interfaces: [ IRoot ]
})
export class CjsCharacterClothScene extends IRoot
{
  /**
   * Which solver steps the cloth: `cpu`, the CPU solver; `off`, none, the garments on their targets. Ours: Carbon's
   * APEX module carried its own cloth settings (`Tr2Apex`, `Apex/Apex_Blue.cpp:11-70` at trinity dbc510a98~1).
   */
  @meta.setting({
    name: "clothSolver",
    category: SettingCategory.CHARACTERS,
    applies: SettingApplies.ALWAYS,
    values: [ "cpu", "off" ]
  })
  static clothSolver = "cpu";

  /** The actors whose garments are in the scene. APEX's scene held them itself. */
  _actors = [];

  /**
   * An actor's garment enters the scene. Ours: APEX's scene took its actor as the actor was created in it
   * (`Tr2ClothingActor::AddToApexScene`, Apex/Tr2ClothingActor.cpp:192 at trinity dbc510a98~1).
   * @param {Tr2ClothingActor} actor The actor.
   * @returns {void}
   */
  AddActor(actor)
  {
    this._actors.push(actor);
  }

  /**
   * An actor's garment leaves the scene. Ours: APEX's actor left its scene as it was released
   * (`Tr2ClothingActor::Cleanup`, Apex/Tr2ClothingActor.cpp:233-251 at trinity dbc510a98~1).
   * @param {Tr2ClothingActor} actor The actor.
   * @returns {void}
   */
  RemoveActor(actor)
  {
    const index = this._actors.indexOf(actor);
    if (index !== -1) this._actors.splice(index, 1);
  }

  /**
   * Takes the frame's step, after the interior scene's dynamics have handed their actors the pose: each garment
   * starts again on its targets where its actor teleported, then the CPU solver steps it, or it stays on its targets,
   * and its helper joints follow. Carbon `Tr2ApexScene::PostUpdate` (Apex/Tr2ApexScene.cpp:297-306 at trinity
   * dbc510a98~1) simulated here.
   *
   * @param {number} _time The interior scene's simulation time in Blue ticks; the step is fixed.
   * @returns {void}
   */
  PostUpdate(_time)
  {
    const cpu = CjsCharacterClothScene.clothSolver === "cpu";
    for (let i = 0; i < this._actors.length; i++)
    {
      const garment = this._actors[i].GetApexRenderable(), layout = garment.layout;
      if (!garment.continuous) CjsCharacterClothSolver.reset(layout);

      if (cpu)
      {
        CjsCharacterClothSolver.step(layout);
        CjsCharacterClothSolver.jointsFromParticles(layout.x, layout.columns, layout.rows, garment.helpers, garment.bindInverse, garment.objectFromWorld, garment.joints);
      }
      else
      {
        layout.prev.set(layout.target);
        CjsCharacterClothSolver.jointsFromParticles(layout.target, layout.columns, layout.rows, garment.helpers, garment.bindInverse, garment.objectFromWorld, garment.joints);
      }
    }
  }

  /**
   * Readies what the interior scene's passes draw, before them: nothing, as the CPU solver stepped in `PostUpdate`.
   * Carbon `Tr2ApexScene::PreRender` (Apex/Tr2ApexScene.cpp:308-316 at trinity dbc510a98~1) fetched the simulation's
   * results here.
   *
   * @param {number} _time The interior scene's last simulation time in Blue ticks.
   * @returns {void}
   */
  PreRender(_time) {}
}
