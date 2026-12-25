import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarController } from "../../../npm/dist/character/avatar/CjsAvatarController.js";
import { CjsAvatarFactory } from "../../../npm/dist/character/avatar/CjsAvatarFactory.js";
import { CjsAvatarDefinition } from "../../../npm/dist/character/avatar/CjsAvatarDefinition.js";
import { CjsAvatarPart } from "../../../npm/dist/character/avatar/CjsAvatarPart.js";
import { CjsAvatar } from "../../../npm/dist/character/avatar/CjsAvatar.js";
import { CjsAvatarDataPartType } from "../../../npm/dist/character/avatar/data/CjsAvatarDataPartType.js";

/** A loaded definition whose synthetic body offers one paired control and one direct control. */
function setup(t, sex, restricted)
{
    const controller = new CjsAvatarController(), factory = new CjsAvatarFactory();
    const definition = new CjsAvatarDefinition(), body = new CjsAvatarPart(), outfit = new CjsAvatarPart();
    const doll = { good: true, IsUpdatePending: () => false };
    definition.sex = sex;
    body.option = "archetypes/synthetic";
    body.strength = 0.75;
    body.SetValues({ sculpt: SculptRows({ face: 0.25, thin: 0.5 }) });
    outfit.option = "synthetic-shirt";
    outfit.palette = "synthetic-palette";
    definition.SetPart("archetype", body);
    definition.SetPart("topOuter", outfit);
    controller.SetFactory(factory);
    controller._definition = definition;
    controller._avatar = { GetFrontDoll: () => doll, SetScaling: value => { doll.scaling = Array.from(value); } };
    controller._ClearChangedParts();
    factory.SetDataMgr({ GetGenericData: () => ({ sculptControls: [
        { name: "weight", title: "Weight", morph: "heavy", negativeMorph: "thin" },
        { name: "muscularity", title: "Muscularity", morph: "muscle", negativeMorph: "" },
        { name: "unsupported", title: "Unsupported", morph: "missing", negativeMorph: "" }
    ] }) });
    t.mock.method(factory, "_GetMorphNames", () => new Map(["heavy", "thin", "muscle"].map(name => [name, { body: true }])));
    t.mock.method(factory, "GetArchetypeName", () => "archetype");
    t.mock.method(factory, "GetSculptRangeData", () => 2);
    t.mock.method(factory, "GetSculptLimitData", () => [
        { name: "heavy", min: 0, max: 0.75 }, { name: "thin", min: 0, max: 0.25 },
        { name: "muscle", min: 0.125, max: 0.625 }
    ]);
    t.mock.method(factory, "GetDefaultMorphData", () => [{ name: "thin", value: 0.125 }]);
    const updates = t.mock.method(factory, "UpdateSlots", (actual, target, names) =>
    {
        assert.equal(actual, definition);
        assert.equal(target, doll);
        assert.deepEqual(names, ["archetype"]);
    });
    const previous = CjsAvatarController.characterSculptRestricted;
    CjsAvatarController.characterSculptRestricted = restricted;
    t.after(() => { CjsAvatarController.characterSculptRestricted = previous; });
    return { controller, factory, definition, body, outfit, updates, doll };
}

for (const sex of ["female", "male"])
{
    test("SetSculpt clamps one edit and preserves unrelated " + sex + " values", t =>
    {
        const { controller, definition, body, outfit, updates } = setup(t, sex, true);
        const before = outfit.GetValues();
        controller.SetSculpt({ heavy: 2, thin: 0, muscle: -1 });
        assert.equal(Sculpt(body.sculpt).get("heavy"), 0.75);
        assert.equal(Sculpt(body.sculpt).get("thin"), 0, "explicit zero overrides the default morph");
        assert.equal(Sculpt(body.sculpt).get("muscle"), 0.125);
        assert.equal(Sculpt(body.sculpt).get("face"), 0.25);
        assert.equal(body.option, "archetypes/synthetic");
        assert.equal(body.strength, 0.75);
        assert.equal(definition.sex, sex);
        assert.deepEqual(outfit.GetValues(), before);
        assert.equal(updates.mock.calls.length, 1);
        controller.SetSculpt({ heavy: 2, thin: 0, muscle: -1 });
        controller.SetSculpt({});
        assert.equal(updates.mock.calls.length, 1, "identical or empty edits do not update");
    });
}

/** A part's sculpt (`CjsAvatarPart.sculpt`, a list of name and weight) as a Map from morph name to weight. */
const Sculpt = list => new Map(Array.from(list, row => [ row.name, row.value ]));

/** Sculpt values, a list of name and weight, from a plain object of weights by morph name. */
const SculptRows = weights => Object.entries(weights).map(([ name, value ]) => ({ name, value }));

test("SetSculpt retains unrestricted ranges and SetScale remains an ordinary unrestricted door", t =>
{
    const { controller, body, definition, updates, doll } = setup(t, "female", false);
    controller.SetSculpt({ heavy: 0, thin: 9, muscle: -9 });
    assert.equal(Sculpt(body.sculpt).has("heavy"), false);
    assert.equal(Sculpt(body.sculpt).get("thin"), 2);
    assert.equal(Sculpt(body.sculpt).get("muscle"), -2);
    assert.equal(updates.mock.calls.length, 1);
    controller.SetScale(3);
    assert.equal(definition.scale, 3);
    assert.deepEqual(doll.scaling, [3, 3, 3]);
});

test("ordinary option and primary palette edits initialize and retain the supported hair secondary palette", async t =>
{
    const { controller, factory, definition } = setup(t, "female", true);
    const hair = new CjsAvatarPart();
    hair.option = "old";
    hair.palette = "old-primary";
    hair.secondaryPalette = "old-secondary";
    hair.customColors = true;
    definition.SetPart("hair", hair);
    controller._ClearChangedParts();
    t.mock.method(factory, "LoadRecords", async () => {});
    t.mock.method(factory, "LoadModels", async () => {});
    t.mock.method(factory, "HasPartTypeData", () => true);
    t.mock.method(factory, "HasOptionData", () => true);
    t.mock.method(factory, "HasPaletteData", value => value === "primary");
    t.mock.method(factory, "HasRecipeShapeData", () => false);
    t.mock.method(factory, "GetOptionPaletteData", () => ({
        optionPalette: CjsAvatarDataPartType.OptionPalette.listed,
        secondaryPalettes: true,
        secondaryPaletteFallback: CjsAvatarDataPartType.SecondaryPaletteFallback.first
    }));
    t.mock.method(factory, "GetPaletteListData", () => [{ path: "primary", paths: ["primary"] }]);
    t.mock.method(factory, "GetSecondaryPaletteListData", () => [{ path: "secondary", paths: ["secondary"] }]);
    t.mock.method(factory, "UpdateSlots", () => {});
    t.mock.method(factory, "UpdateValues", () => {});
    const color = Array.from(hair.color1);
    await controller.SetOption("hair", "new");
    assert.equal(hair.palette, "");
    assert.equal(hair.secondaryPalette, "secondary");
    // Palette selection must also initialize secondary when custom colors had provided every area.
    hair.secondaryPalette = "";
    await controller.SetPalette("hair", "primary");
    assert.equal(hair.palette, "primary");
    assert.equal(hair.secondaryPalette, "secondary");
    assert.equal(hair.customColors, false);
    assert.equal(hair.customColorsKept, true);
    assert.deepEqual(Array.from(hair.color1), color, "no synthetic tint overwrites authored colors");
});

test("controller clip readback follows the live avatar selection and leaves other layers alone", t =>
{
    const controller = new CjsAvatarController(), avatar = new CjsAvatar();
    controller._avatar = avatar;
    avatar._animationLayers = [
        { layer: "", clip: "Idle1", clips: [{ name: "Idle1", path: "res:/synthetic/idle.gr2", index: 0 }, { name: "Fidget", path: "res:/synthetic/fidget.gr2", index: 0 }] },
        { layer: "face", clip: "Expression", clips: [] }
    ];
    avatar._animationNames = [{ clip: "Idle1" }, { clip: "Expression" }];
    avatar._clipStates = [ CjsAvatar.ClipState.READY, CjsAvatar.ClipState.READY ];
    avatar.animationUpdater = { AddSecondaryResPath: () => {}, GetSecondaryAnimationName: path => path };
    t.mock.method(avatar, "_PlayAnimationLayerClip", () => {});
    assert.equal(controller.GetAnimationLayerClip(), "Idle1");
    avatar.SetAnimationLayerClip("", "Fidget");
    assert.equal(controller.GetAnimationLayerClip(), "Fidget");
    assert.equal(controller.GetAnimationLayerClip("face"), "Expression");
    assert.throws(() => controller.GetAnimationLayerClip("missing"), /no layer/u);
});
