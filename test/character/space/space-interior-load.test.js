// A character that arrives by load or `from` is added to its interior at Initialize, as EveEffectRoot2::Initialize does
// for its loaded effect children the work its insert does for one added later (EveEffectRoot2.cpp:60-65 against
// :121-141): the avatar enters the scene with the V5 inputs, and the character is bound to the interior and casts as it does.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsSpaceInterior, CjsAvatar } from "../../../npm/dist/character/index.js";
import { CjsEveChildInteriorAvatar } from "../../../npm/dist/character/space/CjsEveChildInteriorAvatar.js";
import { Dynamic } from "./spaceInteriorFakes.js";

test("a character that arrives by load is added to its interior at Initialize", () =>
{
    const interior = new CjsSpaceInterior();
    interior.castShadow = true;
    const dynamic = Dynamic([]);
    let entered = 0;
    dynamic.AddToScene = () => { entered++; return true; };
    const character = new CjsEveChildInteriorAvatar();
    character.dynamic = dynamic;
    character.castShadow = false;

    // A load fills the list with no insert event.
    interior.effectChildren.SetNotify(null);
    interior.effectChildren.push(character);
    interior.effectChildren.SetNotify(interior);
    assert.equal(entered, 0);

    interior.Initialize();
    assert.equal(entered, 1);
    assert.equal(dynamic.sceneInputs, CjsAvatar.SceneInputs.SCENE_INPUTS_V5);
    assert.equal(character.castShadow, true);
    assert.ok(interior._characters.includes(character));
});
