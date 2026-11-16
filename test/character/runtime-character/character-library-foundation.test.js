import test from "node:test";
import assert from "node:assert/strict";
import { CjsCharacterDataNamedValue, CjsCharacterDataSex, CjsCharacterTextureRoles, CjsPaperDollArchetype } from "../../../npm/dist/character/index.js";
import { installPartsLibrary } from "../../support/partsLibrary.js";

const ROOT = "res:/graphics/character/female/paperdoll/";
const ARCHETYPE = "archetypes/aashape";
const META = "!!python/object:paperDoll.AvatarPartMetaData\n";

/** A complete synthetic foundation with two quality tiers and configured body fallbacks. */
function fixture(t, { extra = [], dependency = "head/head_generic, basenude" } = {})
{
    const files = [
        ARCHETYPE + "/types/aashape.type", ARCHETYPE + "/metadata.yaml", "head/amarr_fixture/metadata.yaml",
        "head/head_generic/head_generic.black", "basenude/basenude.black",
        ...[ "head_d", "head_n", "head_s", "body_d" ].flatMap(channel => [ "_4k", "_512" ].map(tier => ARCHETYPE + "/comp_" + channel + tier + ".png")),
        ...[ "head_d", "head_n", "head_s", "head_m", "body_n", "body_s" ].map(channel => "head/head_generic/comp_" + channel + ".png"),
        ...extra
    ].map(path => ROOT + path);
    return installPartsLibrary(t, ROOT, files, { text: {
        [ROOT + ARCHETYPE + "/metadata.yaml"]: META + "dependantModifiers: [" + dependency + "]\n",
        [ROOT + "head/amarr_fixture/metadata.yaml"]: META + "dependantModifiers: [" + ARCHETYPE + "]\n"
    } });
}

test("foundation queries preserve quality, dependency weights, configured fallbacks and independent values", async t =>
{
    const { library, reads } = fixture(t, { dependency: "head/head_generic###0.5, basenude" });
    const previous = CjsCharacterTextureRoles.characterTextureQuality;
    t.after(() => { CjsCharacterTextureRoles.characterTextureQuality = previous; });
    CjsCharacterTextureRoles.characterTextureQuality = "256";
    const choices = await library.FetchFoundationOptions("female", "4k");
    assert.deepEqual(choices.options.map(entry => entry.id), [ ARCHETYPE ]);
    assert.deepEqual(choices.unavailable, []);
    const high = await library.FetchFoundation("female", ARCHETYPE, "4k");
    const low = await library.FetchFoundation("female", ARCHETYPE, "512");
    const highResolved = CjsPaperDollArchetype.resolve(high), lowResolved = CjsPaperDollArchetype.resolve(low);
    assert.equal(highResolved.bindings.head.DiffuseMap, ROOT + ARCHETYPE + "/comp_head_d_4k.png");
    assert.equal(lowResolved.bindings.head.DiffuseMap, ROOT + ARCHETYPE + "/comp_head_d_512.png");
    assert.equal(high.parts[0].dependencies[0].weight, 0.5);
    assert.equal(highResolved.origins.body.NormalMap.fallback, true);
    high.parts[0].textures["head.DiffuseMap"] = "changed";
    assert.equal((await library.FetchFoundation("female", ARCHETYPE, "4k")).parts[0].textures["head.DiffuseMap"], highResolved.bindings.head.DiffuseMap);
    assert.equal(reads.some(path => /\.(png|black)$/u.test(path)), false, "facts do not load textures or models");
    await assert.rejects(library.FetchFoundationOptions("female"), /quality is required/);
    await assert.rejects(library.FetchFoundationOptions("female", "unknown"), /Unknown character texture quality/);
});

test("foundation availability and resource selection follow installed rules", async t =>
{
    const { library } = fixture(t);
    await library.FetchFoundationOptions("female", "4k");
    const installed = library.GetLibrary();
    installed.generic.foundationMaps.push(Object.assign(new CjsCharacterDataNamedValue(), { name: "head.DiffuseMap", value: "absent_head_d" }),
        Object.assign(new CjsCharacterDataNamedValue(), { name: "body.DiffuseMap", value: "body_d" }));
    library.InstallLibrary(installed);
    const result = await library.FetchFoundationOptions("female", "4k");
    assert.deepEqual(result.options, []);
    assert.equal(result.unavailable[0].id, ARCHETYPE);
    await assert.rejects(library.FetchFoundation("female", ARCHETYPE, "4k"), /Unknown foundation/);
});

test("foundation head model and channel fallbacks come from installed data", async t =>
{
    const { library } = fixture(t, { extra: [ "head/head_generic/alternate.black", "basenude/body_n.png" ] });
    await library.FetchFoundationOptions("female", "4k");
    const facts = library.GetSexFacts("female"), installed = library.GetLibrary();
    installed.generic.foundationHeadModel = "alternate.black";
    installed.generic.sexes.push(Object.assign(new CjsCharacterDataSex(), {
        name: "female", root: facts.root, skeleton: facts.skeleton, genericHead: facts.genericHead, body: facts.body,
        bodyFallbacks: [
            Object.assign(new CjsCharacterDataNamedValue(), { name: "body.NormalMap", value: "basenude" }),
            Object.assign(new CjsCharacterDataNamedValue(), { name: "body.SpecularMap", value: "head/head_generic" })
        ]
    }));
    library.InstallLibrary(installed);
    const result = CjsPaperDollArchetype.resolve(await library.FetchFoundation("female", ARCHETYPE, "4k"));
    assert.equal(result.bindings.body.NormalMap, ROOT + "basenude/body_n.png");
    assert.equal(result.models.find(entry => entry.part === "head/head_generic").path, ROOT + "head/head_generic/alternate.black");
});

test("foundation closure rejects a cycle", async t =>
{
    const { library } = fixture(t, { dependency: ARCHETYPE });
    await assert.rejects(library.FetchFoundation("female", ARCHETYPE, "4k"), /Cyclic authored foundation dependency/);
});

test("foundation listing rejects a library replacement while resolving bloodlines", async t =>
{
    const { library } = fixture(t);
    const fetch = library.FetchBloodline;
    t.mock.method(library, "FetchBloodline", async function (...args)
    {
        const result = await fetch.apply(this, args);
        this.InstallLibrary(this.GetLibrary());
        return result;
    });
    await assert.rejects(library.FetchFoundationOptions("female", "4k"), /replaced during a foundation listing/);
});

test("foundation closure rejects a library replacement while reading metadata", async t =>
{
    const { library } = fixture(t);
    const fetch = library.FetchPartMetadata;
    t.mock.method(library, "FetchPartMetadata", async function (...args)
    {
        const result = await fetch.apply(this, args);
        this.InstallLibrary(this.GetLibrary());
        return result;
    });
    await assert.rejects(library.FetchFoundation("female", ARCHETYPE, "4k"), /replaced during a foundation load/);
});

test("foundation closure rejects a missing dependency", async t =>
{
    const { library } = fixture(t, { dependency: "missing/part" });
    await assert.rejects(library.FetchFoundation("female", ARCHETYPE, "4k"), /Missing foundation part/);
});

test("foundation closure rejects ambiguous models", async t =>
{
    const { library } = fixture(t, { extra: [ "basenude/second.black" ] });
    await assert.rejects(library.FetchFoundation("female", ARCHETYPE, "4k"), /Ambiguous foundation model/);
});

test("foundation closure rejects ambiguous texture channels", async t =>
{
    const { library } = fixture(t, { extra: [ ARCHETYPE + "/other_head_n_4k.png" ] });
    await assert.rejects(library.FetchFoundation("female", ARCHETYPE, "4k"), /Ambiguous foundation channel/);
});
