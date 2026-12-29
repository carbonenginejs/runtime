import test from "node:test";
import assert from "node:assert/strict";
import { ClassInfo } from "../../../npm/dist/blue/exposure/ClassInfo.js";
import { VarEntry } from "../../../npm/dist/blue/exposure/VarEntry.js";
import { classRows } from "../../support/classRows.js";
import { getRegisteredConstructor } from "../../../npm/dist/blue/exposure/registry.js";
import { CjsCharacterYamlFormat } from "@carbonenginejs/resources/formats/character";
import { CjsAvatarPartMetaData, CjsCharacterLibraryConfiguration, CjsProjectedDecal, Tr2InteriorLightSource } from "../../../npm/dist/character/index.js";
import { createCharacterYamlTagHandlers, readCharacterYamlObject } from "../../../npm/dist/character/formats/yaml.js";
const { rowsOf } = classRows(ClassInfo);

const prefix = "tag:yaml.org,2002:python/object:";

/** Reads as the library does: through the character format, as plain values, the handlers building the records. */
function Read(source)
{
    return CjsCharacterYamlFormat.readRaw(source, {
        preservePythonTags: false,
        intAsBigInt: false,
        tagPolicy: "handle",
        sourceName: "res:/test/character.yaml",
        tagHandlers: createCharacterYamlTagHandlers(CjsCharacterLibraryConfiguration.sourceLists, CjsCharacterLibraryConfiguration.tagNames)
    });
}

test("the Python class names are the registered names, and the older decal module path reads through the generic's tag names", () =>
{
    assert.equal(getRegisteredConstructor("paperDoll.AvatarPartMetaData"), CjsAvatarPartMetaData);
    assert.equal(getRegisteredConstructor("paperDoll.ProjectedDecal"), CjsProjectedDecal);
    assert.equal(getRegisteredConstructor("eve.client.script.paperDoll.projectedDecals.ProjectedDecal"), null, "a content tag is not a class name");
    for (const name of [ "paperDoll.ProjectedDecal", "eve.client.script.paperDoll.projectedDecals.ProjectedDecal" ])
    {
        const decal = Read(`!!python/object:${name}\nlabel: authored\nlayer: 3\ntexturePath: res:/Original/Decal.dds\n`);
        assert.equal(Object.getPrototypeOf(decal), CjsProjectedDecal.prototype);
        assert.equal(decal.label, "authored");
        assert.equal(decal.layer, 3);
        assert.equal(decal.texturePath, "res:/Original/Decal.dds");
    }
});

test("one handler supports registry names and preserves YAML alias identity", () =>
{
    const handlers = createCharacterYamlTagHandlers(CjsCharacterLibraryConfiguration.sourceLists, CjsCharacterLibraryConfiguration.tagNames);
    assert.equal(handlers.get(prefix + "paperDoll.ProjectedDecal"), handlers.get(prefix + "paperDoll.AvatarPartMetaData"));
    const source = "first: &part !!python/object:paperDoll.AvatarPartMetaData\n  dependantModifiers: [hair/style###0.5]\n  numColorAreas: 2\nsecond: *part\n";
    const value = Read(source);
    assert.equal(Object.getPrototypeOf(value.first), CjsAvatarPartMetaData.prototype);
    assert.equal(value.first, value.second);
    assert.deepEqual(value.first.dependantModifiers.map(entry => ({ path: entry.path, weight: entry.weight })), [ { path: "hair/style", weight: 0.5 } ]);
    assert.equal(value.first.numColorAreas, 2);
    assert.notEqual(Read(source).first, value.first);
});

test("an unstated numColorAreas reads as -1, apart from an authored 0", () =>
{
    // 8 of 548 shipped metadata.yaml files omit it; readers then count the zone map's areas.
    assert.equal(Read("!!python/object:paperDoll.AvatarPartMetaData\nforcesLooseTop: false\n").numColorAreas, -1);
    assert.equal(Read("!!python/object:paperDoll.AvatarPartMetaData\nnumColorAreas: 0\n").numColorAreas, 0);
});

test("unknown object tags and non-mapping values are rejected without execution", () =>
{
    assert.throws(() => Read("!!python/object:missing.Class {}"), /no explicit handler/);
    assert.throws(() => readCharacterYamlObject({}, { tag: prefix + "missing.Class", sourceName: "sample" }, CjsCharacterLibraryConfiguration.sourceLists, CjsCharacterLibraryConfiguration.tagNames), /unregistered Python object/);
    assert.throws(() => Read("!!python/object:paperDoll.ProjectedDecal [1, 2]"), /plain values object/);
    assert.throws(() => Read("!!python/object:paperDoll.ProjectedDecal null"), /plain values object/);
});

test("tag hydration normalizes declared nulls: a string or list reads empty, any other value member keeps its default", () =>
{
    const metadata = Read("!!python/object:paperDoll.AvatarPartMetaData\noccludesModifiers: null\nalternativeTextureSourcePath: null\nwap: null\nsoundTag: null\n");
    assert.equal(metadata.occludesModifiers.length, 0);
    assert.equal(metadata.alternativeTextureSourcePath, "");
    assert.equal(metadata.wap, false);
    assert.equal(metadata.soundTag, 0);
    const decal = Read("!!python/object:paperDoll.ProjectedDecal\nmaskResource: null\ntextureResource: null\nlayeres: 2\n");
    assert.equal(decal.maskResource, "");
    assert.equal(decal.textureResource, "");
    assert.equal(decal.layeres, 2);
    assert.equal(decal.layer, 0);
    // Not authored: the reader leaves the field's default, -1.
    assert.equal(Read("!!python/object:paperDoll.ProjectedDecal {}").layeres, -1);
});

test("a metadata file without soundTag or wap reads 0 and false, a modifier without a weight reads 1, and the values come back in", () =>
{
    const metadata = Read("!!python/object:paperDoll.AvatarPartMetaData\ndependantModifiers: [hair/style, utilityshapes/pinchtuckshape###0.5]\noccludesModifiers: [utilityshapes/tucktopshape]\n");
    assert.equal(metadata.soundTag, 0);
    assert.equal(metadata.wap, false);
    assert.deepEqual(metadata.dependantModifiers.map(entry => ({ path: entry.path, weight: entry.weight })), [ { path: "hair/style", weight: 1 }, { path: "utilityshapes/pinchtuckshape", weight: 0.5 } ]);
    assert.deepEqual(metadata.occludesModifiers.map(entry => ({ path: entry.path, weight: entry.weight })), [ { path: "utilityshapes/tucktopshape", weight: 1 } ]);

    // No member holds a null its type refuses, so the values make a new record with the same values.
    // Each modifier is an object with its own GUID, which a new record makes anew: the values are equal without them.
    const values = metadata.GetValues();
    assert.deepEqual(CjsAvatarPartMetaData.from(values).GetValues({ skipGUIDs: true }), metadata.GetValues({ skipGUIDs: true }));
});

test("only the two light YAML flags accept numeric boolean normalization", () =>
{
    const light = Read("!!python/object:Tr2InteriorLightSource\nprimaryLighting: 0\nuseKelvinColor: 1\n");
    assert.equal(Object.getPrototypeOf(light), Tr2InteriorLightSource.prototype);
    assert.equal(light.primaryLighting, false);
    assert.equal(light.useKelvinColor, true);
    assert.equal(VarEntry.typeNameOf(rowsOf(Tr2InteriorLightSource).find(field => field.name === "primaryLighting")), "boolean");
});
