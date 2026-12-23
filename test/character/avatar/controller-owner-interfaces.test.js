// The avatar owns controllers as Carbon's space object does: its exposure maps ITr2ControllerOwner and
// ITr2GrannyAnimationOwner (EveSpaceObject2_Blue.cpp:203-204), so the casts a controller action makes on its owner
// (Tr2ActionSetExternalControllerVariable.cpp:89-110, Tr2ActionPlayMeshAnimation.cpp:46,69) accept it.
import test from "node:test";
import assert from "node:assert/strict";
import { BeClasses } from "../../../npm/dist/blue/exposure/registry.js";
import { BlueClasses } from "../../../npm/dist/blue/exposure/BlueClasses.js";
import { CjsAvatar } from "../../../npm/dist/character/index.js";
import { ITr2ControllerOwner } from "../../../npm/dist/trinity/controllers/ITr2ControllerOwner.js";
import { ITr2GrannyAnimationOwner } from "../../../npm/dist/trinity/core/animation/ITr2GrannyAnimationOwner.js";

test("the avatar answers QueryThisInterface for ITr2ControllerOwner and ITr2GrannyAnimationOwner", () =>
{
    const avatar = new CjsAvatar();
    const silent = BlueClasses.BLUEQIOPT.BEQI_SILENT;

    assert.equal(BeClasses.QueryThisInterface(avatar, ITr2ControllerOwner, avatar.constructor, silent), avatar);
    assert.equal(BeClasses.QueryThisInterface(avatar, ITr2GrannyAnimationOwner, avatar.constructor, silent), avatar);
});
