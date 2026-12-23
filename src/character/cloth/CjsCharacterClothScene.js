import { IRoot } from "#exposure/IRoot";
import { meta } from "#schema";

/**
 * The cloth simulation of one interior scene: the scene makes one, hands it to each dynamic that enters, and runs it
 * each frame. Its `PostUpdate`, after the dynamics' update, takes the frame's step; its `PreRender`, before the
 * scene's passes, readies what they draw. It holds no actors yet and runs no solver, so both do nothing.
 *
 * Its Carbon counterpart is `Tr2ApexScene`, removed with APEX in trinity dbc510a98 (`Apex/Tr2ApexScene.h:21-136`,
 * `.cpp` at dbc510a98~1): `Tr2InteriorScene` made one and called its `PostUpdate` and `PreRender` at the same points
 * (`Interior/Tr2InteriorScene.cpp:174-178, 395-398, 415-418` at dbc510a98~1). Carbon's took one variable step through APEX;
 * the solvers here are ours. Carbon's parallel mode (`PreUpdate`, `PostRender`) and the LOD resource budget it was
 * handed are not ported.
 */
@meta.define({
  name: "CjsCharacterClothScene"
})
export class CjsCharacterClothScene extends IRoot
{
  /**
   * Takes the frame's step, after the interior scene's dynamics have handed their actors the pose. Carbon
   * `Tr2ApexScene::PostUpdate` (Apex/Tr2ApexScene.cpp:297-306 at trinity dbc510a98~1) simulated here.
   *
   * @param {number} _time The interior scene's simulation time in Blue ticks.
   * @returns {void}
   */
  PostUpdate(_time) {}

  /**
   * Readies what the interior scene's passes draw, before them. Carbon `Tr2ApexScene::PreRender`
   * (Apex/Tr2ApexScene.cpp:308-316 at trinity dbc510a98~1) fetched the simulation's results here.
   *
   * @param {number} _time The interior scene's last simulation time in Blue ticks.
   * @returns {void}
   */
  PreRender(_time) {}
}
