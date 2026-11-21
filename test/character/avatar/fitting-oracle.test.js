// The fitting weights against the client's own: each character-select character's `blendshapes.yaml`
// (`res:/graphics/character/unique/characterselect/<name>/`) is the client's morph weights for the outfit its recipe
// (`res:/graphics/character/dnafiles/characterselect/<name>.prs`) describes. The client's paper doll is Python and not
// in Carbon, so these files are the evidence for the fitting rule (`CjsAvatarRules.resolveUtilityShapes`). `aam` has
// no recipe; its outfit is the nude male, the sex's default.
//
// Each character's names compared are our fitting's, the client's utility shapes (the names both sexes'
// `utilityshapes/modifiernames.yaml` list) and the character's pinned names. A pinned name in `differing` is known to
// differ for a reason outside the combining rule: our weight must still be the pinned one and the client's must differ,
// so a fix takes it off the list.
//
// Game files are never committed (org rule). The test reads through tools-core's service and skips when it is not
// running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarDataMgr, CjsAvatarFactory } from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache, blue } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;

/**
 * The names known to differ from the client's, by character: our weight for each name (undefined where ours has none)
 * and the reason.
 * @type {Array<{ characters: string[], ours: Object<string, number|undefined>, reason: string }>}
 */
const differing = [
    {
        characters: [ "achura", "brutor", "civire", "deteis", "gallente", "intaki", "jinmei", "sebiestor", "vherokior" ].map(name => name + "femaleclothing"),
        ours: { beltinshape: 1, tightdrapeshape: 0.95, pinchtuckshape: -1.5 },
        reason: "ours shows the female legs under these trousers and adds their shapes; the recipe lists no "
            + "bottominner/legs_nude and the client applies none of them. The reader keeps a recipe's carrier entries unapplied"
    },
    {
        characters: [ "achura", "amarr", "brutor", "civire", "deteis", "gallente", "intaki", "jinmei", "khanid", "nikunni", "sebiestor", "vherokior" ].map(name => name + "femaleclothing"),
        ours: { loosechestshape: 0.3 },
        reason: "every female shirt asks for loosechestshape###0.3 and nothing else names it; the client has 1"
    },
    {
        characters: [ "amarrfemaleclothing", "khanidfemaleclothing", "nikunnifemaleclothing" ],
        ours: { pushhemhighshape: 0.35 },
        reason: "pantsaf01 asks for PushHemhighShape###0.35 and nothing else names it; the client has 0.25"
    },
    {
        characters: [ "amarrmaleclothing", "khanidmaleclothing", "nikunnimaleclothing" ],
        ours: { pinchhipsshape: 0.19999999999999996 },
        reason: "the recipe's own dependants/drape/standard entry (no worn part lists a drape) adds the drape's #0.01; "
            + "the reader keeps a recipe's dependant entries unapplied"
    },
    {
        characters: [ "vherokiormaleclothing" ],
        ours: { pinchtuckshape: -1 },
        reason: "the recipe lists bottominner/legs_nude, which the client keeps under the trousers; its occlusion counts"
    }
];

/** A shipped file's bytes from the service. */
async function Bytes(path)
{
    const response = await fetch(base + "/resources/" + path.replace(/^res:\//u, ""));
    if (!response.ok) throw new Error(path + ": " + response.status);
    return new Uint8Array(await response.arrayBuffer());
}

/** A shipped text file. */
async function Text(path)
{
    return new TextDecoder().decode(await Bytes(path));
}

test("the fitting weights of the 25 character-select characters are the client's", { skip: resources.skip ?? false, timeout: 600000 }, async t =>
{
    const index = (await (await fetch(base + "/app/resfileindex.txt")).text()).split("\n").filter(line => line.startsWith("res:/graphics/character/"));
    const cache = new RemoteFileCache();
    cache.AddFileIndex(index.join("\n"));
    const paths = new BluePaths();
    paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));
    const resMan = new BlueResMan({ source: { Read: path => Bytes(path.replace(/\.black$/u, ".red")) } });
    const previous = installBlueServices({ paths, resMan }, false);
    t.after(() =>
    {
        installBlueServices(previous, previous.running);
        resMan.Clear();
    });
    CjsAvatarFactory.registerObjectBuilders(resMan);
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
    const factory = new CjsAvatarFactory();
    factory.SetDataMgr(mgr);

    // The utility shapes' names, both sexes'.
    const utility = new Set();
    for (const sex of mgr.GetGenericData().sexes)
    {
        const listed = await Text(sex.root + mgr.GetGenericData().utilityShapeFolder + "/modifiernames.yaml");
        for (const line of listed.split(/\r?\n/u)) if (line.trim() !== "") utility.add(line.trim().toLowerCase());
    }

    // The characters: every character-select folder with a blendshapes.yaml, each with its recipe or, without one, the
    // nude male.
    const folder = "res:/graphics/character/unique/characterselect/";
    const names = Array.from(blue.paths.Filter(folder + "*/blendshapes.yaml")).map(path => path.slice(folder.length, path.lastIndexOf("/"))).sort();
    assert.equal(names.length, 25);

    const known = new Map();
    for (const entry of differing) for (const character of entry.characters) for (const name of Object.keys(entry.ours))
        known.set(character + "|" + name, { name, ours: entry.ours[name], reason: entry.reason });

    let exact = 0, compared = 0, pinned = 0;
    for (const character of names)
    {
        const recipe = "res:/graphics/character/dnafiles/characterselect/" + character + ".prs";
        const definition = Array.from(blue.paths.Filter(recipe)).length ? await factory.ReadRecipe(recipe) : factory.ReadDefault("male");
        await factory.LoadRecords(definition);
        const ours = factory.ApplyRules(definition).fitting.weights;

        const client = {};
        for (const match of (await Text(folder + character + "/blendshapes.yaml")).replace(/[{}\n]/gu, " ").matchAll(/([A-Za-z0-9_]+):\s*(-?[0-9.e+-]+)/gu))
            client[match[1]] = Number(match[2]);

        let same = true;
        const pins = Array.from(known.entries()).filter(([ key ]) => key.startsWith(character + "|")).map(([ , pin ]) => pin.name);
        for (const name of new Set([ ...Object.keys(ours), ...Object.keys(client).filter(key => utility.has(key)), ...pins ]))
        {
            compared++;
            const pin = known.get(character + "|" + name);
            if (pin === undefined) assert.equal(ours[name], client[name], character + " " + name);
            else
            {
                pinned++;
                assert.equal(ours[name], pin.ours, character + " " + name + " moved from its pinned weight (" + pin.reason + ")");
                assert.notEqual(ours[name], client[name], character + " " + name + " now matches; take it off the list (" + pin.reason + ")");
                same = false;
            }
        }
        if (same) exact++;
    }
    t.diagnostic(exact + " of 25 characters match exactly; " + compared + " names compared, " + pinned + " pinned");
    assert.equal(pinned, known.size);
    assert.equal(pinned, 46);
});
