/**
 * A glasses item's accessory-region areas sample its own maps whole. The item draws its maps whole into its own
 * private outputs, not into a region of an atlas, so the generic's area rules give its frame (BRDF linear) and lens
 * (glass) areas TransformUV0 the identity over the area placement, which read only a quarter of each map
 * (goggles_01's frame UVs span 0.011-0.997). Another accessory category in the same region keeps the placement.
 * Reads the shipped catalogue data only; no content.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarDataMgr } from "../../../npm/dist/character/index.js";
import { Tr2Effect } from "../../../npm/dist/trinity/shader/Tr2Effect.js";
import { Tr2Vector4Parameter } from "../../../npm/dist/trinity/shader/parameter/Tr2Vector4Parameter.js";
import { TriBatchType } from "../../../npm/dist/global/consts/graphics/index.js";

/** The accessory-region rect goggles_01's frame authors. */
const ACC_RECT = [ 0.75, 0.75, 0.875, 1 ];

/**
 * An area's effect as authored: its shader and its placement rect.
 * @param {string} shader The shader file name.
 * @returns {Tr2Effect}
 */
function Area(shader)
{
    const effect = new Tr2Effect(), placement = new Tr2Vector4Parameter();
    effect.effectFilePath = "res:/graphics/effect/managed/interior/avatar/" + shader;
    placement.name = "TransformUV0";
    placement.value.set(ACC_RECT);
    effect.parameters.push(placement);
    return effect;
}

/**
 * Whether a resolved setup sets TransformUV0 to the identity.
 * @param {{ parameters: Object<string, number[]> }} setup The setup.
 * @returns {boolean}
 */
function IsIdentity(setup)
{
    const value = setup.parameters.TransformUV0;
    return value !== undefined && value[0] === 0 && value[1] === 0 && value[2] === 1 && value[3] === 1;
}

test("a glasses item's accessory-region frame and lens sample its maps whole; another accessory keeps the placement", () =>
{
    const mgr = new CjsAvatarDataMgr();
    assert.ok(mgr.SetData(CjsAvatarDataMgr.shippedData()), "the shipped data loads");

    const frame = mgr.GetEffectSetup(Area("skinnedavatarbrdflinear.fx"), "accessories/glasses", TriBatchType.TRIBATCHTYPE_OPAQUE);
    assert.ok(frame.region === "acc", "the frame is placed in the accessory region");
    assert.ok(IsIdentity(frame.setup), "the frame samples the item's maps whole");

    const lens = mgr.GetEffectSetup(Area("glassshader.fx"), "accessories/glasses", TriBatchType.TRIBATCHTYPE_TRANSPARENT);
    assert.ok(lens.region === "acc", "the lens is placed in the accessory region");
    assert.ok(IsIdentity(lens.setup), "the lens samples the item's maps whole");

    const earring = mgr.GetEffectSetup(Area("skinnedavatarbrdflinear.fx"), "accessories/earslow", TriBatchType.TRIBATCHTYPE_OPAQUE);
    assert.ok(earring.region === "acc" && !IsIdentity(earring.setup), "another accessory category keeps the area placement");
});
