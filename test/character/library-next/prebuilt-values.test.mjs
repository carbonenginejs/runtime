import assert from "node:assert/strict";
import test from "node:test";
import { classes, runtime } from "./support.mjs";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";

const { BluePaths, BlueResMan, BlueResFileSystemRemote, CjsLoadingObject, RemoteFileCache, blue } = await runtime("blue/index.js");
const { CjsYamlFormat } = await runtime("resource/formats/yaml/CjsYamlFormat.js");
const { YamlReader } = await runtime("blue/formats/yaml/YamlReader.js");
const { ClassInfo } = await runtime("blue/exposure/ClassInfo.js");
const { CjsAvatarNextDataMgr } = classes;

const path = "res:/authored-library.yaml";
const document = `_type: CjsAvatarNextLibrary
female:
  bottomOuter:
    _type: CjsAvatarNextPartDataBottomOuter
    listing:
    - _type: CjsAvatarNextPartDataListEntry
      name: saved
      typeID: null
      item:
        _type: CjsAvatarNextPartDataBottomOuterItem
        _id: saved-item
        name: saved
        folder: bottomouter/saved
        typeID: null
        palette: ""
        color: null
        covers: [3, 4]
        dependantParts:
        - _type: CjsAvatarNextPartDataModifier
          path: dependants/drape
          weight: null
        shapes:
          _type: CjsAvatarNextPartDataShapes
          requests:
          - _type: CjsAvatarNextPartDataModifier
            path: utilityshapes/tuck
            weight: {_type: CjsDataDouble, value: 0}
    - _type: CjsAvatarNextPartDataListEntry
      name: alias
      item: {_ref: saved-item}
`;

async function setup(t, text = document)
{
    const cache = new RemoteFileCache();
    cache.AddFileIndex(`${path},synthetic/library,checksum,1`);
    const paths = new BluePaths();
    paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));
    const resMan = new BlueResMan({ autoPurgePolicy: false, source: { Read: async () => new TextEncoder().encode(text) } });
    await configureResourceManager(resMan);
    const previous = { paths: blue.paths, resMan: blue.resMan };
    Object.assign(blue, { paths, resMan });
    t.after(() => { Object.assign(blue, previous); resMan.Clear(); });
    const manager = new CjsAvatarNextDataMgr();
    t.after(() => manager.Clear());
    return { resMan, manager };
}

test("prebuilt graph values preserve polymorphic references, nullable fields and nested lists through resMan", async t =>
{
    const { resMan, manager } = await setup(t);
    const original = resMan.LoadObject.bind(resMan);
    const loads = t.mock.method(resMan, "LoadObject", (...args) => original(...args));
    assert.deepEqual(await Promise.all([manager.LoadData(path), manager.LoadData(path)]), [true, true]);
    assert.equal(loads.mock.calls.length, 1);
    const library = manager.GetLibrary();
    const [saved, alias] = library.female.bottomOuter.listing;
    assert.equal(saved.item, alias.item);
    assert.equal(saved.item.constructor, classes.CjsAvatarNextPartDataBottomOuterItem);
    assert.deepEqual(saved.item.covers, [3, 4]);
    assert.equal(saved.typeID, null);
    assert.equal(saved.item.typeID, null);
    assert.equal(saved.item.palette, "");
    assert.equal(saved.item.color, null);
    assert.equal(saved.item.dependantParts[0].weight, null);
    assert.equal(saved.item.shapes.requests[0].weight.value, 0);
    assert.equal(saved.item.shapes.requests[0].constructor, classes.CjsAvatarNextPartDataModifier);
    const copy = await library.female.bottomOuter.Fetch("saved");
    assert.notEqual(copy, saved.item);
    copy.folder = "bottomouter/edited";
    library.female.bottomOuter.Set("saved", copy);
    assert.equal((await library.female.bottomOuter.Fetch("saved")).folder, "bottomouter/edited");
    assert.equal(alias.item.folder, "bottomouter/saved");
    assert.equal(library.female.bottomOuter.folder, "bottomouter");
});

test("prebuilt builder accepts declared base and derived values but rejects unrelated and unknown types", async t =>
{
    const { resMan, manager } = await setup(t);
    manager._RegisterLibraryReader();
    const loader = CjsLoadingObject.getObjectLoader("cjsavatar");
    const read = itemClass =>
    {
        let text = document.replace("_type: CjsAvatarNextPartDataBottomOuterItem", `_type: ${itemClass}`);
        // covers belongs to the derived item, not its base.
        if (itemClass === "CjsAvatarNextPartDataItem") text = text.replace("        covers: [3, 4]\n", "");
        return loader(new TextEncoder().encode(text), { path }).CreateObject(0);
    };
    assert.equal(read("CjsAvatarNextPartDataItem").female.bottomOuter.listing[0].item.constructor, classes.CjsAvatarNextPartDataItem);
    assert.equal(read("CjsAvatarNextPartDataBottomOuterItem").female.bottomOuter.listing[0].item.constructor, classes.CjsAvatarNextPartDataBottomOuterItem);
    assert.throws(() => read("CjsAvatarNextPartDataPalette"), /type|expected|assign|accept/i);
    assert.throws(() => read("UnregisteredAvatarItem"), /UnregisteredAvatarItem/);
});

test("prebuilt values exported to YAML reload as independent graphs with internal references", async t =>
{
    const { resMan, manager } = await setup(t);
    assert.equal(await manager.LoadData(path), true);
    const first = manager.GetLibrary();
    const values = blue.classes.graph.GetValues(first, { skipGUIDs: true });
    const text = CjsYamlFormat.write(values);
    manager._RegisterLibraryReader();
    const builder = CjsLoadingObject.getObjectLoader("cjsavatar")(new TextEncoder().encode(text), { path });
    const a = builder.CreateObject(0), b = builder.CreateObject(0);
    assert.notEqual(a, b);
    assert.notEqual(a.female.bottomOuter.listing[0].item, first.female.bottomOuter.listing[0].item);
    assert.equal(a.female.bottomOuter.listing[0].item, a.female.bottomOuter.listing[1].item);
    assert.equal(a.female.bottomOuter.listing[0].item.constructor, classes.CjsAvatarNextPartDataBottomOuterItem);
    assert.deepEqual(blue.classes.graph.GetValues(a, { skipGUIDs: true }), values);
});

test("native YAML defaults still omit authored rows", () =>
{
    const reader = new YamlReader();
    reader.SetDoInitialize(false);
    // The native reader builds IRoots only (IRootReaderBase.js:70 calls ClassType), so the defaults case reads an item.
    const item = reader.CreateObjectFromString("type: CjsAvatarNextPartDataBottomOuterItem\nname: authored\n");
    assert.equal(item.name, "");
});

test("native reference acceptance stays strict", { todo: "YamlReader has no allowedOrigins, so the strictness of its reference rows is not testable here" }, () =>
{
    const text = "type: CjsAvatarNextPartDataListEntry\nname: authored\nitem:\n  type: CjsAvatarNextPartDataBottomOuterItem\n  name: saved\n";
    const reader = new YamlReader();
    reader.SetDoInitialize(false);
    reader.allowedOrigins = ClassInfo.valuesOrigins;
    assert.throws(() => reader.CreateObjectFromString(text), /item: Incorrect type for member/);
});

test("sex-owned content round-trips without rules, sex fields or pattern placement leakage", async t =>
{
    const { resMan, manager } = await setup(t);
    manager._RegisterLibraryReader();
    t.mock.method(resMan, "LoadObject", () => { throw new Error("Unexpected source fetch"); });
    const library = new classes.CjsAvatarNextLibrary(), defaults = new classes.CjsAvatarNextLibrary();
    library.patterns.Create("shared", { layer1: { textureResFilePath: "res:/synthetic/pattern.dds", projectionTypeV: 1, isTargetMtl2: true } });
    for (const [sex, rotation] of [["female", 15], ["male", 30]])
    {
        const owner = library[sex];
        const metadataResFilePath = sex === "female" ? "" : "res:/synthetic/metadata.yaml";
        const values = {
            folder: "head/same", model: "res:/synthetic/" + sex + ".black", metadataResFilePath,
            alternativeTextureSourcePath: sex === "female" ? "" : "head/other",
            dependantParts: [{ path: "archetypes/same", weight: null }],
            shapes: { requests: [{ path: "utilityshapes/same", weight: { value: 0 } }] },
            maps: [{ role: "d", region: "head", tiers: [
                { tier: "", path: "res:/synthetic/base.png" }, { tier: "4k", path: "res:/synthetic/large.png" }
            ] }]
        };
        owner.parts.Create("head/same", values);
        owner.archetype.Create("same", { ...values, folder: "archetypes/same", head: "head/" + sex, morphTarget: sex + "Shape" });
        owner.bottomOuter.Create("same", { color: {
            pattern: "shared", patternRotation: { value: rotation }, patternTransform: { value: [rotation, 0, 2, 3] },
            patternColor1: { value: [0.25, 0.5, 0.75, 1] }
        } });
        owner.foundation.body = "changed-rule";
        owner.archetype.morphTargetSuffix = "changed-rule";
    }
    library.generic.foundation.headModel = "changed-rule";
    for (const full of [false, true])
    {
        const options = { skipDefaults: !full, skipGUIDs: true };
        const values = blue.classes.graph.GetValues(library, options);
        assert.equal("generic" in values, false);
        assert.equal("foundation" in values, false);
        assert.equal("archetype" in values, false);
        for (const sex of ["female", "male"])
        {
            assert.equal("foundation" in values[sex], false);
            assert.equal("itemClass" in values[sex].parts, false);
            assert.equal("morphTargetSuffix" in values[sex].archetype, false);
            assert.equal("sex" in values[sex].parts.listing[0], false);
            assert.equal("sex" in values[sex].parts.listing[0].item, false);
        }
        const text = CjsYamlFormat.write(values);
        const builder = CjsLoadingObject.getObjectLoader("cjsavatar")(new TextEncoder().encode(text), { path });
        const a = builder.CreateObject(0), b = builder.CreateObject(0);
        assert.deepEqual(blue.classes.graph.GetValues(a, options), values);
        assert.equal(a.generic.foundation.headModel, defaults.generic.foundation.headModel);
        for (const sex of ["female", "male"])
        {
            assert.equal(a[sex].foundation.body, defaults[sex].foundation.body);
            assert.equal(a[sex].foundation.skeleton, defaults[sex].foundation.skeleton);
            assert.equal(a[sex].archetype.morphTargetSuffix, defaults[sex].archetype.morphTargetSuffix);
            const part = await a[sex].parts.Fetch("head/same");
            assert.equal(part.constructor, classes.CjsAvatarNextFoundationPartItem);
            assert.equal(part.metadataResFilePath, sex === "female" ? "" : "res:/synthetic/metadata.yaml");
            assert.equal(part.dependantParts[0].weight, null);
            assert.equal(part.shapes.requests[0].weight.value, 0);
            assert.equal(part.maps[0].tiers.length, 2);
            assert.equal((await a[sex].archetype.Fetch("same")).metadataResFilePath, part.metadataResFilePath);
            a[sex].parts.Create("created", { metadataResFilePath: "res:/synthetic/created.yaml" });
            assert.equal((await a[sex].parts.Fetch("created")).constructor, classes.CjsAvatarNextFoundationPartItem);
            assert.equal((await a[sex].parts.Fetch("created")).metadataResFilePath, "res:/synthetic/created.yaml");
            assert.equal(b[sex].parts.Has("created"), false);
        }
        const female = await a.female.bottomOuter.Fetch("same");
        female.color.patternRotation.value = 45;
        a.female.bottomOuter.Set("same", female);
        assert.equal((await a.male.bottomOuter.Fetch("same")).color.patternRotation.value, 30);
        assert.equal((await b.female.bottomOuter.Fetch("same")).color.patternRotation.value, 15);
        const definition = await a.patterns.Fetch("shared");
        for (const field of ["transform", "rotation", "projection", "placement", "patternColor1", "patternColor2", "patternColor3"])
            assert.equal(field in definition.layer1, false, field);
        a.female.bottomOuter.Create("unset", { color: { pattern: "shared" } });
        assert.equal((await a.female.bottomOuter.Fetch("unset")).color.patternTransform, null);
    }
});
