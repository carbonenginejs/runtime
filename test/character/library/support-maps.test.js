// The foundation's support maps on the default document: the archetype part carries its own head and body maps, the
// generic head's under `support_` keys and the eyelash folder's under `lash_` keys, as the library builder writes them.
// Checked: the maps each kind of area takes (`CjsAvatarLibFactory.getSupportMaps`), the eyes' base read from the
// library's model (`getEyeBase`), and the lashes' layer the archetype's bake gives (`getLashLayer`, `SetupBake`).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { CjsAvatarLibData, CjsAvatarLibFactory, CjsAvatarPartData } from "../../../npm/dist/character/avatar/library/index.js";
import { CjsAvatarDoll } from "../../../npm/dist/character/index.js";
import { Tr2Effect, Tr2Mesh, Tr2MeshArea, TriTextureParameter } from "../../../npm/dist/trinity/index.js";

const documentJson = JSON.parse(readFileSync(new URL("../../../src/character/avatar/library/defaults/defaultLibrary.json", import.meta.url), "utf8"));
const generic = documentJson.generic;
const root = "res:/f/";

/** The archetype's maps by key, each its base file under a folder of its own. */
const MAPS = {
    head_d: "basenude/head_d.png", head_n: "basenude/head_n.png", head_s: "basenude/head_s.png",
    body_d: "basenude/body_d.png", body_n: "head_generic/body_n.png", body_s: "head_generic/body_s.png",
    support_head_d: "head_generic/head_d.png", support_head_n: "head_generic/head_n.png",
    support_head_s: "head_generic/head_s.png", support_head_m: "head_generic/head_m.png",
    lash_detail: "eyelashes_01/colorize_head_l.png", lash_zones: "eyelashes_01/colorize_head_z.png",
    lash_specular: "eyelashes_01/comp_head_s.png"
};

/** A factory holding the archetype, its cut mask shipping at 512 too, and the skin. */
function Factory()
{
    const json = structuredClone(documentJson);
    const maps = Object.entries(MAPS).map(([ name, path ]) => ({ name, resFilePath: root + path, tiers: name === "support_head_m" ? [ "_512" ] : [] }));
    json.female.parts = [ { name: "base", category: "archetype", maps }, { name: "skin_basic", category: "skin", partPath: "skintone/basic" } ];
    const factory = new CjsAvatarLibFactory();
    assert.equal(factory.dataMgr.SetData(CjsAvatarLibData.from(json, { source: "json" })), true);
    return factory;
}

const archetypeOf = factory => factory.dataMgr.GetPartData("female", "base");

test("each kind of area takes the foundation's and the support maps the old build handed it", () =>
{
    const maps = CjsAvatarLibFactory.getSupportMaps(generic, archetypeOf(Factory()), "512"), at = key => root + MAPS[key];
    const cutMask = root + "head_generic/head_m_512.png";
    const other = { DiffuseMap: at("support_head_d"), NormalMap: at("support_head_n"), SpecularMap: at("support_head_s") };

    assert.deepEqual(maps.supportMaps, { CutMaskMap: cutMask });
    assert.deepEqual(maps.head, { DiffuseMap: at("head_d"), NormalMap: at("head_n"), SpecularMap: at("head_s"), CutMaskMap: cutMask });
    assert.deepEqual(maps.eye, { ...other, EyeReflectionCube: generic.eyeMaps[0].value });
    assert.deepEqual(maps.rest, { ...other, CutMaskMap: cutMask });
    assert.deepEqual(maps.lash, { ...other, CutMaskMap: cutMask, SpecularMap: at("lash_specular") });
    assert.deepEqual(maps.body, { DiffuseMap: at("body_d"), NormalMap: at("body_n"), SpecularMap: at("body_s"), CutMaskMap: generic.bodyMaps[0].value });
});

test("the eyes' base is the maps an eye mesh is handed, else those the model's first eye mesh authors", () =>
{
    const effect = new Tr2Effect();
    for (const name of [ "DiffuseMap", "NormalMap", "SpecularMap" ])
    {
        const texture = new TriTextureParameter();
        texture.name = name;
        texture.resourcePath = "res:/eye/" + name + ".png";
        effect.resources.Append(texture);
    }
    const area = new Tr2MeshArea(), mesh = new Tr2Mesh();
    area.effect = effect;
    mesh.name = documentJson.female.headEyeMeshes[1];
    mesh.AddArea(0, area);

    const sexData = { headEyeMeshes: documentJson.female.headEyeMeshes };
    const own = CjsAvatarLibFactory.getEyeBase(generic, sexData, { model: { meshes: [ mesh ] } }, { NormalMap: "res:/handed/n.png" });
    assert.deepEqual(own, { DiffuseMap: "res:/eye/DiffuseMap.png", NormalMap: "res:/handed/n.png", SpecularMap: "res:/eye/SpecularMap.png" });
    assert.deepEqual(CjsAvatarLibFactory.getEyeBase(generic, sexData, { model: null }, {}), {});
});

test("the archetype's bake ends with the lashes' layer, the detail colourised through its zones", () =>
{
    const factory = Factory();
    const plan = factory.CreatePlan(CjsAvatarPartData.from({
        sex: "female", parts: [ { category: "archetype", name: "base" }, { category: "skin", name: "skin_basic" } ]
    }, { source: "json" }));
    const doll = new CjsAvatarDoll();
    factory.SetupBake(plan, plan.GetSlot("composition"), doll, []);

    const layers = doll.GetUpdateSlot("archetype").layers, lash = layers[layers.length - 1];
    assert.equal(lash.output, generic.eyelashOutput);
    assert.deepEqual(lash.textures, { texture: root + MAPS.lash_detail, zone: root + MAPS.lash_zones });
    assert.deepEqual(Array.from(lash.colours[0]), generic.eyelashColors[0].map(Math.fround));
    assert.equal(lash.colours[generic.eyelashNumColorAreas], null);
});
