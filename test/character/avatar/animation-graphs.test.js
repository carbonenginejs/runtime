// The catalogue's animation graphs (animation control engine, step S1): `LoadAnimationData` decodes, once per sex, the
// root-level parameters nodes of each graph the sex's layer rows name, and `GetAnimationData(sex).graphs` hands them in
// the shape `Tr2GStateAnimation.InstantiateCharacter` takes; each decoded layer keeps its graph, its parameters node's
// name and its amount beside its weight; each answer is the caller's copy. The counts, defaults and ranges below are the shipped graphs' own (spec
// § 1.2, read from the decoded `.gsf`).
//
// Game files are never committed (org rule): the test reads through tools-core's service and skips when it is not
// running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarDataMgr } from "../../../npm/dist/character/index.js";
import { Tr2GStateAnimation } from "../../../npm/dist/character/trinity/trinityCore/Tr2GStateAnimation.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
import "../../../npm/dist/trinity/index.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;
const skip = resources.skip ?? false;

const FOLDER = "res:/animation_gstate/gstate/";

/**
 * Each sex's graphs, in the order its layer rows first name them, and each graph's parameters nodes' output counts, in
 * the root state machine's child order (spec § 1.2 lists the same names and counts alphabetically).
 */
const GRAPHS = {
    female: [
        { path: FOLDER + "charactercreator_gstate_female_master.gsf", nodes: { Controls: 11 } },
        { path: FOLDER + "female_gstate_speech_03.gsf", nodes: { Visemes: 17, Talking: 4, "Face Tweaks": 18, Controls: 19, Emotions: 8 } }
    ],
    male: [
        { path: FOLDER + "charactercreator_gstate_male_master.gsf", nodes: { Controls: 11 } },
        { path: FOLDER + "male_master_gstate.gsf", nodes: { Controls: 11, "Face Tweaks": 21, Talking: 7, BodyControls: 14, Emotions: 8, Visemes: 17 } }
    ]
};

/** The `Visemes` outputs, in output order. */
const VISEMES = [ "AA", "AH", "AO", "AW", "OY", "EH", "IH", "EY", "y", "r", "l", "w", "m", "n", "CH", "f", "x" ];

let lines = null;

/**
 * Installs Blue's services reading the animation graphs from tools-core, for one test; they are put back after it.
 * @param {import("node:test").TestContext} t The test.
 * @returns {Promise<void>}
 */
async function Content(t)
{
    lines ??= (await (await fetch(base + "/app/resfileindex.txt")).text()).split("\n").filter(line => line.startsWith("res:/animation_gstate/"));
    const cache = new RemoteFileCache();
    cache.AddFileIndex(lines.join("\n"));
    const paths = new BluePaths();
    paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));
    const resMan = new BlueResMan({ autoPurgePolicy: false, source: { Read: path => resources.Read(path) } });
    await configureResourceManager(resMan);
    const previous = installBlueServices({ paths, resMan }, false);
    t.after(() =>
    {
        installBlueServices(previous, previous.running);
        resMan.Clear();
    });
}

/**
 * A catalogue with the shipped data, a sex's animation read.
 * @param {import("node:test").TestContext} t The test.
 * @param {string} sex The sex.
 * @returns {Promise<import("../../../npm/dist/character/avatar/data/CjsAvatarDataMgr.js").CjsAvatarAnimationData>}
 */
async function AnimationData(t, sex)
{
    await Content(t);
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
    assert.equal(await mgr.LoadAnimationData(sex), true);
    return mgr.GetAnimationData(sex);
}

/** One graph's parameter of a node name and name. */
function Parameter(graph, nodeName, name)
{
    return graph.parameterNodes.find(node => node.name === nodeName).parameters.find(parameter => parameter.name === name);
}

for (const sex of Object.keys(GRAPHS))
{
    test(`${sex}: each graph's root-level parameters nodes, names and counts as the graph has them, as plain values`, { skip }, async t =>
    {
        const data = await AnimationData(t, sex);

        assert.deepEqual(data.graphs.map(graph => graph.path), GRAPHS[sex].map(graph => graph.path));
        for (let i = 0; i < data.graphs.length; i++)
        {
            const graph = data.graphs[i];
            assert.deepEqual(graph.parameterNodes.map(node => [ node.name, node.parameters.length ]), Object.entries(GRAPHS[sex][i].nodes), graph.path);
            assert.deepEqual(JSON.parse(JSON.stringify(graph)), graph, graph.path + " holds values only");
            for (const node of graph.parameterNodes)
            {
                for (const parameter of node.parameters) assert.deepEqual(Object.keys(parameter), [ "name", "value", "min", "max", "maxSpeed", "accel", "type" ]);
            }
        }
    });

    test(`${sex}: the creator graph's Controls defaults and HeadYaw range; the speech graph's Visemes`, { skip }, async t =>
    {
        const [ creator, speech ] = (await AnimationData(t, sex)).graphs;

        assert.equal(Parameter(creator, "Controls", "EmotionsAmount").value, 0.5);
        assert.equal(Parameter(creator, "Controls", "BreathingAmount").value, 1);
        const yaw = Parameter(creator, "Controls", "HeadYaw");
        assert.deepEqual([ yaw.min, yaw.max ], [ -1, 1 ]);

        const visemes = speech.parameterNodes.find(node => node.name === "Visemes").parameters;
        assert.deepEqual(visemes.map(parameter => parameter.name), VISEMES);
        for (const parameter of visemes) assert.deepEqual([ parameter.value, parameter.min, parameter.max ], [ 0, 0, 1 ], parameter.name);
    });

    test(`${sex}: each layer keeps its graph, parameters node and amount, and its weight is that parameter's default`, { skip }, async t =>
    {
        const data = await AnimationData(t, sex);

        for (const layer of data.layers)
        {
            const graph = data.graphs.find(value => value.path === layer.graph);
            assert.notEqual(graph, undefined, layer.layer + ": " + layer.graph);
            if (layer.parameters === "")
            {
                assert.deepEqual([ layer.weight, layer.weightMin, layer.weightMax ], [ 1, 1, 1 ], layer.layer);
                continue;
            }
            const parameter = Parameter(graph, layer.parameters, layer.amount);
            assert.deepEqual([ layer.weight, layer.weightMin, layer.weightMax ], [ parameter.value, parameter.min, parameter.max ], layer.layer);
        }

        const named = data.layers.filter(layer => layer.layer !== "").map(layer => [ layer.layer, layer.parameters, layer.amount ]);
        // One mouth layer per viseme blend, in the container's `Into` order, which is the outputs' order; `x` has none (S4).
        const mouth = VISEMES.filter(name => name !== "x").map((name, i) => [ "3mouth" + String(i).padStart(2, "0"), "Visemes", name ]);
        assert.deepEqual(named, [ [ "1face", "Controls", "EmotionsAmount" ], [ "2breath", "Controls", "BreathingAmount" ], ...mouth ]);
    });

    test(`${sex}: a Tr2GStateAnimation instantiated over each graph has one parameter object per output`, { skip }, async t =>
    {
        const data = await AnimationData(t, sex);

        for (let i = 0; i < data.graphs.length; i++)
        {
            const animation = new Tr2GStateAnimation();
            animation.InstantiateCharacter(data.graphs[i].parameterNodes);
            const sum = Object.values(GRAPHS[sex][i].nodes).reduce((total, count) => total + count, 0);
            assert.equal(animation.parameters.length, sum, data.graphs[i].path);
            assert.deepEqual(animation.GetTopLevelParameterNodeNames(), Object.keys(GRAPHS[sex][i].nodes));
        }
    });
}

test("a layer whose parameters node is not a child of the graph's root state machine is refused", { skip }, async t =>
{
    await Content(t);
    const data = CjsAvatarDataMgr.shippedData();
    // The creator graph's `Female/Timer` is a parameters node inside the `Female` blend graph, with one output.
    Object.assign(data.generic.animationLayers.find(row => row.sex === "female" && row.layer === "1face"), { parameters: "Female/Timer", amount: "Parameter" });
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(data), true);
    await assert.rejects(mgr.LoadAnimationData("female"), /Female\/Timer is not a child of its root state machine/u);
});

test("each answer's graphs and layers are the caller's copy: a write to them does not reach the next answer", { skip }, async t =>
{
    await Content(t);
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
    assert.equal(await mgr.LoadAnimationData("female"), true);
    const answer = mgr.GetAnimationData("female"), before = structuredClone(answer);

    const parameter = answer.graphs[0].parameterNodes[0].parameters[0];
    parameter.value = parameter.max + 1;
    answer.graphs[0].parameterNodes.pop();
    answer.graphs.push({ path: "written", parameterNodes: [] });
    answer.layers[0].weight = -1;
    answer.layers[0].clips[0].path = "written";
    answer.layers[0].bones.push("written");
    answer.layers.pop();

    const next = mgr.GetAnimationData("female");
    assert.deepEqual(next, before);
    assert.notEqual(next.graphs, answer.graphs);
    assert.notEqual(next.layers, answer.layers);
});
