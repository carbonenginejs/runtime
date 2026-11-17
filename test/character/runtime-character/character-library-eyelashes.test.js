import test from "node:test";
import assert from "node:assert/strict";
import { CjsCharacterDataSex } from "../../../npm/dist/character/index.js";
import { installPartsLibrary } from "../../support/partsLibrary.js";

const ROOT = "res:/graphics/character/female/paperdoll/";
const CATEGORY = "makeup/eyelashes/";

/** A real indexed library with two lash options, including one before the configured default. */
function fixture(t, omitSpecular = false)
{
    const files = [ "aaa", "eyelashes_01" ].flatMap(name => [
        `types/${name}.type`, "colorize_head_l.png", "colorize_head_z.png",
        ...(omitSpecular ? [] : [ "comp_head_s.png" ])
    ].map(file => ROOT + CATEGORY + name + "/" + file));
    return installPartsLibrary(t, ROOT, files, { overrides: { FetchMaterialMaskAreas__Zone: async () => [ 1, 2, 3 ] } });
}

test("eyelash facts select the configured option rather than the first and return independent cached values", async t =>
{
    const { library, reads } = fixture(t);
    const result = await library.FetchEyelashes("female");
    assert.equal(result.option.id, "eyelashes_01");
    const folder = ROOT + CATEGORY + "eyelashes_01/";
    assert.equal(result.detail, folder + "colorize_head_l.png");
    assert.equal(result.zones, folder + "colorize_head_z.png");
    assert.equal(result.specular, folder + "comp_head_s.png");
    assert.deepEqual(result.colors.map(color => Array.from(color)), [ [ 0, 0, 0, 1 ], [ 0, 0, 0, 1 ], [ 0, 0, 0, 1 ] ]);
    assert.equal(result.palette, null);
    assert.deepEqual([ result.width, result.height ], [ 2048, 1024 ]);
    assert.equal(reads.some(path => path.endsWith(".png")), false);
    result.colors[0][0] = 1;
    result.option.id = "changed";
    const again = await library.FetchEyelashes("female");
    assert.equal(again.colors[0][0], 0);
    assert.equal(again.option.id, "eyelashes_01");
});

test("installed sex data changes eyelash selection and dimensions and invalidates the cached answer", async t =>
{
    const { library } = fixture(t);
    await library.FetchEyelashes("female");
    const installed = library.GetLibrary();
    installed.generic.sexes.push(Object.assign(new CjsCharacterDataSex(), {
        name: "female", root: ROOT, eyelashCategory: "makeup/eyelashes", eyelashOption: "aaa",
        eyelashWidth: 512, eyelashHeight: 256
    }));
    const saved = installed.GetData().generic.sexes.find(sex => sex.name === "female");
    assert.equal(saved.eyelashOption, "aaa");
    assert.equal(saved.eyelashWidth, 512);
    library.InstallLibrary(installed);
    const result = await library.FetchEyelashes("female");
    assert.equal(result.option.id, "aaa");
    assert.equal(result.specular, ROOT + CATEGORY + "aaa/comp_head_s.png");
    assert.deepEqual([ result.width, result.height ], [ 512, 256 ]);
});

test("eyelash facts reject incomplete maps before composition", async t =>
{
    const { library } = fixture(t, true);
    await assert.rejects(library.FetchEyelashes("female"), /Incomplete eyelash maps/);
});

test("pre-existing sex records use shipped eyelash configuration without replacing their other facts", async t =>
{
    const { library } = fixture(t);
    // Start the lazy source, then replace only its sex record, as a saved library predating these fields does.
    await library.FetchOptions("female", "makeup/eyelashes");
    const installed = library.GetLibrary();
    const sex = Object.assign(new CjsCharacterDataSex(), { name: "female", root: ROOT, skeleton: "res:/custom/rig.gr2" });
    installed.generic.sexes.push(sex);
    library.InstallLibrary(installed);
    const result = await library.FetchEyelashes("female");
    assert.equal(result.option.id, "eyelashes_01");
    assert.deepEqual([ result.width, result.height ], [ 2048, 1024 ]);
    assert.equal(library.GetSexFacts("female").skeleton, "res:/custom/rig.gr2");
    assert.equal(sex.eyelashOption, "");
    sex.eyelashWidth = 512;
    library.InstallLibrary(installed);
    await assert.rejects(library.FetchEyelashes("female"), /Incomplete eyelash configuration/);
});

test("eyelash facts retain null for unsupported slots instead of rejecting or filling them", async t =>
{
    const { library } = fixture(t);
    t.mock.method(library, "FetchMaterialMaskAreas__Zone", async () => [ 2 ]);
    const result = await library.FetchEyelashes("female");
    assert.deepEqual(result.colorAreas, [ 2 ]);
    assert.deepEqual(result.colors, [ null, Float32Array.of(0, 0, 0, 1), null ]);
});
