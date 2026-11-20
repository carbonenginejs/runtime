// Captures the old side of catalogue-doors.test.js: the literals the test read from today's source text, and each of
// today's library doors (`CjsCharacterLibraryManager`, with `CjsPaperDollArchetype.resolve`) on the real content the
// test reads, both sexes, keyed by the input the test hands the matching catalogue door.
//
// Needs tools-core (CJS_TOOLS_SERVER, default http://127.0.0.1:5510); the build is the one the service calls latest.
// Run from the runtime folder: node test/character/avatar/fixtures/capture/catalogue-doors.mjs
import { readFileSync } from "node:fs";
import { CjsCharacterFactory, CjsCharacterLibraryManager, CjsCharacterTextureRoles, CjsPaperDollArchetype } from "../../../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache, blue } from "../../../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../../../npm/dist/blue/blue.js";
import { TriBatchType } from "../../../../../npm/dist/global/consts/graphics/index.js";
import { LOADOBJECT_INIT_FLAG } from "../../../../../npm/dist/global/consts/blue.js";
import { CjsAvatarDataMgr } from "../../../../../npm/dist/character/index.js";
import "../../../../../npm/dist/trinity/index.js";
import { configureResourceManager } from "../../../../support/configuredResMan.js";
import "../../../../support/frameLoop.js";
import { clientResources } from "../../../../support/clientResources.js";
import { WriteFixture } from "./fixture.mjs";

const SCRIPT = "test/character/avatar/fixtures/capture/catalogue-doors.mjs";

/** The one match group of a pattern in a runtime character source file's text. */
function SourceValue(path, pattern)
{
    const match = readFileSync(new URL("../../../../../src/character/" + path, import.meta.url), "utf8").match(pattern);
    if (match === null) throw new Error(path + " no longer holds " + pattern);
    return match[1];
}

// The literals.
const beard = "application/composers/CjsPaperDollBeardSource.js", hair = "application/composers/CjsPaperDollHairSource.js";
const compositor = "application/compositor/CjsPaperDollCompositor.js", morph = "application/CjsPaperDollMorphController.js";
WriteFixture("catalogue-doors", "old-literals", {
    capturedFrom: [ "source text: " + [ beard, hair, compositor, morph, "library/CjsCharacterLibraryManager.js" ].join(", ") ],
    script: SCRIPT
}, {
    beardEffectShader: SourceValue(beard, /if \(!\/(.+)\/iu\.test\(effect\.effectFilePath\)\)/u),
    beardLengthParameter: SourceValue(beard, /GetResourceByName\("([A-Za-z]+)"\)\.SetResource\(this\._length\.resource\)/u),
    beardEffectFile: SourceValue("library/CjsCharacterLibraryManager.js", /facts\.folders\.map\(folder => folder \+ "([^"]+)"\)/u),
    hairRegions: SourceValue(hair, /if \(!(\[[^\]]+\])\.includes\(region\)\) return null;/u),
    hairPrimaryArea: SourceValue(hair, /const primary = records\.filter\(record => record\.areas\.includes\((\d+)\)\)/u),
    neutralLayers: SourceValue(compositor, /for \(const \[ key, color \] of (\[ \[.+\] \])\)/u),
    neutralOperation: SourceValue(compositor, /layers\[key\] = \{ effect: await this\.(\w+)\(await this\.Texture\("dynamic:\/color\/" \+ color\), CjsPaperDollCompositor\.full\)/u),
    clear: SourceValue(compositor, /static clear = (vec4\.create\(\));/u),
    archetypeMorphPattern: SourceValue(morph, /new RegExp\("\^" \+ name \+ "([^"]+)", "i"\)/u),
    morphNameSuffix: SourceValue(morph, /target\.name\.replace\(\/([^/]+)\/u, ""\)/u)
});

// The doors, on real content.
const resources = await clientResources();
if (resources.skip) throw new Error(resources.skip);
const base = (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;
const index = (await (await fetch(base + "/app/resfileindex.txt")).text()).split("\n").filter(line => line.startsWith("res:/graphics/character/"));
const cache = new RemoteFileCache();
cache.AddFileIndex(index.join("\n"));
const paths = new BluePaths();
paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));
const resMan = new BlueResMan({ source: { Read: path => resources.Read(path) } });
await configureResourceManager(resMan);
const library = new CjsCharacterLibraryManager();
installBlueServices({ paths, resMan, characterLibrary: library }, false);
library.Initialize({ resMan });
CjsCharacterFactory.registerObjectBuilders(resMan);

const mgr = new CjsAvatarDataMgr();
mgr.SetData(CjsAvatarDataMgr.shippedData());
const generic = mgr.GetGenericData();
const quality = CjsCharacterTextureRoles.characterTextureQuality;
const load = path => blue.resMan.LoadObject(path, LOADOBJECT_INIT_FLAG.LDOBJ_DONT_INITIALIZE);

/** Today's areas without the authored UV the input doors add. */
function WithoutAuthoredUV(meshes)
{
    return meshes.map(mesh => ({ ...mesh, areas: mesh.areas.map(({ authoredUV, ...area }) => area) }));
}

const sexes = {};
for (const sex of generic.sexes)
{
    const root = sex.root, answer = { bloodlines: {}, foundations: [], unavailable: [] };

    // Every archetype's bloodline, by the archetype's part name (the catalogue lists them).
    for (const archetype of mgr.ListPartNames(sex.name, "archetype")) answer.bloodlines[archetype] = await library.FetchBloodline(sex.name, archetype.slice(root.length));

    // Every offered foundation, resolved, with its brow carrier and that carrier's areas; the unoffered ones' ids.
    const { options, unavailable } = await library.FetchFoundationOptions(sex.name, quality);
    for (const option of options)
    {
        const today = await library.FetchFoundation(sex.name, option.id, quality), resolved = CjsPaperDollArchetype.resolve(today);
        const brow = await library.FetchBrowCarrierInput(resolved);
        answer.foundations.push({
            id: option.id, foundation: today,
            resolved: { bindings: resolved.bindings, origins: resolved.origins, supportBindings: resolved.supportBindings, models: resolved.models, dependencies: resolved.dependencies },
            browCarrier: {
                part: brow.part, category: brow.category, modelPath: brow.modelPath, skeleton: brow.skeleton,
                dependencies: brow.dependencies, supportBindings: brow.supportBindings
            },
            browCarrierMeshes: WithoutAuthoredUV(brow.meshes)
        });
    }
    answer.unavailable = unavailable.map(entry => entry.id);

    // The mesh dependants, then each model whose areas the test compares: every dependant version, the body carriers,
    // the generic head and every hair style that has areas.
    answer.meshDependants = await library.FetchMeshDependants(sex.name);
    const areas = [];
    for (const entry of answer.meshDependants) for (const version of entry.versions) areas.push([ version.model, entry.category ]);
    for (const carrier of (await library.FetchBodyCarriers(sex.name)).carriers) areas.push([ carrier.model, carrier.category ]);
    const headPath = root + sex.genericHead + "/" + generic.foundationHeadModel;
    areas.push([ headPath, CjsAvatarDataMgr.partPathCategory(sex.genericHead) ]);
    for (const option of await library.FetchOptions(sex.name, "hair"))
    {
        const found = await library.FetchOptionAreas(option);
        if (found !== null) areas.push([ found.model, option.category ]);
    }
    // Each model once, by path and category; the list keeps the test's order and repeats.
    answer.models = areas.map(([ path, category ]) => [ path, category ]);
    answer.modelAreas = {};
    for (const [ path, category ] of areas) answer.modelAreas[path + "|" + category] ??= await library.FetchModelAreas(path, category);

    answer.eyeWet = await library.FetchEyeWet(sex.name);
    const lashes = await library.FetchEyelashes(sex.name);
    answer.eyelashes = {
        option: lashes.option.typePath, folder: lashes.option.folder, detail: lashes.detail, zones: lashes.zones, specular: lashes.specular,
        width: lashes.width, height: lashes.height
    };

    // Every beard style: its part and variation, its fur effect's path, and that effect's setup.
    answer.beards = [];
    for (const option of await library.FetchOptions(sex.name, "beard"))
    {
        const part = await library.FetchOptionPart(option), path = (await library.FetchBeardEffectPath(option)) ?? "";
        const setup = path === "" ? null : library.GetEffectSetup(await load(path), option.category, TriBatchType.TRIBATCHTYPE_TRANSPARENT);
        answer.beards.push({ id: option.id, category: option.category, part: part.part, variation: part.variation, path, setup });
    }
    sexes[sex.name] = answer;
}

const meta = {
    capturedFrom: [ "CjsCharacterLibraryManager: _MorphCorrections, FetchBloodline, FetchFoundationOptions, FetchFoundation, FetchBrowCarrierInput, "
        + "FetchMeshDependants, FetchBodyCarriers, FetchOptions, FetchOptionAreas, FetchModelAreas, FetchEyeWet, FetchEyelashes, FetchOptionPart, "
        + "FetchBeardEffectPath, GetEffectSetup; CjsPaperDollArchetype.resolve; CjsCharacterTextureRoles.characterTextureQuality" ],
    script: SCRIPT, clientBuild: resources.build
};
WriteFixture("catalogue-doors", "old-doors", meta, { morphCorrections: library._MorphCorrections(), quality, sexes });
resMan.Clear();
process.exit(0);
