// The Incarna material classes (Tr2MaterialRes, Tr2MaterialMesh, Tr2MaterialArea, Tr2MaterialParameterStore,
// Tr2MaterialRes.h, Tr2MaterialParameterStore.h): exported by the character layer and registered, so a shipped
// placeable's _materials.black reads. The read takes a real file from the local tools-core service and skips when it
// does not answer (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import assert from "node:assert/strict";
import test from "node:test";
import * as character from "../../npm/dist/character/index.js";
import { BeClasses } from "../../npm/dist/blue/exposure/registry.js";
import { CjsBlackFormat } from "../../npm/dist/blue/formats/black/index.js";

const NAMES = [ "Tr2MaterialRes", "Tr2MaterialMesh", "Tr2MaterialArea", "Tr2MaterialParameterStore" ];
const SERVER = process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510";
const FILE = "graphics/placeable/caldari/railing_typea_01_cal/railing_typea_01_cal_materials.black";

/** The file's bytes, or null when the service does not answer. */
async function Read()
{
    try
    {
        const response = await fetch(`${SERVER}/eve/latest/resources/${FILE}`);
        return response.ok ? new Uint8Array(await response.arrayBuffer()) : null;
    }
    catch
    {
        return null;
    }
}

const bytes = await Read();

test("the Incarna material classes are exported by the character layer and registered", () =>
{
    for (const name of NAMES)
    {
        assert.equal(typeof character[name], "function", name + " is exported");
        assert.notEqual(BeClasses.GetClassRegistration(name), null, name + " is registered");
    }
});

test("a shipped placeable's _materials.black reads: a Tr2MaterialRes of meshes, areas and parameter stores", { skip: bytes === null ? "the tools-core service does not answer" : false }, () =>
{
    const json = CjsBlackFormat.toJSON(CjsBlackFormat.readPayload(bytes, {})).object;
    const text = JSON.stringify(json);
    assert.equal(json._type, "Tr2MaterialRes");
    for (const name of [ "Tr2MaterialMesh", "Tr2MaterialArea", "Tr2MaterialParameterStore" ]) assert.ok(text.includes(`"${name}"`), name + " is in the file");
});

test("Tr2MaterialParameterStore.FindParameter takes a local entry, a local null shadow, then the parent's", () =>
{
    const parent = new character.Tr2MaterialParameterStore();
    const child = new character.Tr2MaterialParameterStore();
    const parentValue = { name: "Glow", value: 1 };
    const childValue = { name: "Glow", value: 2 };

    parent.parameters.insert([ "Glow", parentValue ]);
    child.parent = parent;
    assert.equal(child.FindParameter("Glow"), parentValue);
    assert.equal(child.FindParameter("Missing"), null);

    child.parameters.insert([ "Glow", null ]);
    assert.equal(child.FindParameter("Glow"), null, "a local null shadows the parent");

    const shadowed = new character.Tr2MaterialParameterStore();
    shadowed.parent = parent;
    shadowed.parameters.insert([ "Glow", childValue ]);
    assert.equal(shadowed.FindParameter("Glow"), childValue);
});
