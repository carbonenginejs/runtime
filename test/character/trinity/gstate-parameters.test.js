// Tr2GStateAnimation's parameter path, headless and with no avatar: InstantiateCharacter builds one Tr2GStateParameter
// per output of the graph's root-level parameters nodes (Tr2GStateAnimation.cpp:151-193, 401-412), the queries read
// the graph's data, the setters write the graph's values, ResetParamsToDefault restores them (cpp:130-149), and
// PrePhysicsAnimation pushes the objects' values into the graph and keeps the animation time (cpp:1045-1074).
//
// Run against the four shipped graphs, read through tools-core's service and decoded by the catalogue's graph reader
// (CjsAvatarDataMgr.readGraph). The catalogue does not yet hand the parameters nodes, so ParameterNodes below projects
// them in the shape InstantiateCharacter takes. Game files are never committed (org rule): the test skips when the
// service is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarDataMgr } from "../../../npm/dist/character/index.js";
import { Tr2GStateAnimation } from "../../../npm/dist/character/trinity/trinityCore/Tr2GStateAnimation.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache } from "../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../npm/dist/blue/blue.js";
import { Tr2FloatParameter, Tr2Renderer, TriValueBinding } from "../../../npm/dist/trinity/index.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;
const skip = resources.skip ?? false;

const FOLDER = "res:/animation_gstate/gstate/";

/** The four shipped graphs and each one's root-level parameters nodes with their output counts (spec § 1.2). */
const GRAPHS = {
    fc: { path: FOLDER + "charactercreator_gstate_female_master.gsf", nodes: { Controls: 11 } },
    mc: { path: FOLDER + "charactercreator_gstate_male_master.gsf", nodes: { Controls: 11 } },
    fs: { path: FOLDER + "female_gstate_speech_03.gsf", nodes: { Controls: 19, Emotions: 8, "Face Tweaks": 18, Talking: 4, Visemes: 17 } },
    ms: { path: FOLDER + "male_master_gstate.gsf", nodes: { BodyControls: 14, Controls: 11, Emotions: 8, "Face Tweaks": 21, Talking: 7, Visemes: 17 } }
};

/** The `Visemes` outputs, in output order. */
const VISEMES = [ "AA", "AH", "AO", "AW", "OY", "EH", "IH", "EY", "y", "r", "l", "w", "m", "n", "CH", "f", "x" ];

/** Each graph's decoded document, read once. */
const decoded = new Map();

/**
 * Installs Blue's services reading the animation graphs from tools-core, for one test (animation.test.js's).
 * @param {import("node:test").TestContext} t The test.
 * @returns {Promise<void>}
 */
async function Content(t)
{
    const index = (await (await fetch(base + "/app/resfileindex.txt")).text()).split("\n").filter(line => line.startsWith(FOLDER));
    const cache = new RemoteFileCache();
    cache.AddFileIndex(index.join("\n"));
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
 * A graph's root-level parameters nodes, in child order, each output's name and its DefaultValue, MinValue, MaxValue,
 * MaxSpeed, Accel and Type: the shape the catalogue is to hand InstantiateCharacter (spec § 2.4).
 * @param {import("node:test").TestContext} t The test.
 * @param {string} key The graph's key in GRAPHS.
 * @returns {Promise<{ name: string, parameters: { name: string, value: number, min: number, max: number, maxSpeed: number, accel: number, type: number }[] }[]>}
 */
async function ParameterNodes(t, key)
{
    if (!decoded.has(key))
    {
        await Content(t);
        const graph = await CjsAvatarDataMgr.readGraph(GRAPHS[key].path);
        assert.notEqual(graph, null, GRAPHS[key].path);
        decoded.set(key, graph);
    }

    const nodes = [];
    for (const child of decoded.get(key).GetStateMachine().containerToken.ChildTokens)
    {
        const node = child.Variant;
        if (!node.parametersToken) continue;
        nodes.push({
            name: node.nodeToken.Name,
            parameters: node.parametersToken.Parameters.map((parameter, i) => ({
                name: node.nodeToken.OutputEdges[i].EdgeName,
                value: parameter.DefaultValue, min: parameter.MinValue, max: parameter.MaxValue,
                maxSpeed: parameter.MaxSpeed, accel: parameter.Accel, type: parameter.Type
            }))
        });
    }
    return nodes;
}

/**
 * A Tr2GStateAnimation instantiated over a graph's parameters nodes.
 * @param {import("node:test").TestContext} t The test.
 * @param {string} key The graph's key in GRAPHS.
 * @returns {Promise<{ animation: Tr2GStateAnimation, nodes: object[] }>}
 */
async function Instantiated(t, key)
{
    const nodes = await ParameterNodes(t, key);
    const animation = new Tr2GStateAnimation();
    animation.InstantiateCharacter(nodes);
    return { animation, nodes };
}

/** The parameter object of a node name and name. */
function ParameterObject(animation, nodeName, name)
{
    return animation.parameters.find(parameter => parameter.nodename === nodeName && parameter.name === name);
}

for (const key of Object.keys(GRAPHS))
{
    test(`${key}: one parameter object per root-level parameters output, and every query equals the graph's data`, { skip }, async t =>
    {
        const { animation, nodes } = await Instantiated(t, key);

        assert.deepEqual(Object.fromEntries(nodes.map(node => [ node.name, node.parameters.length ])), GRAPHS[key].nodes);
        assert.deepEqual(animation.GetTopLevelParameterNodeNames(), nodes.map(node => node.name));
        assert.equal(animation.parameters.length, Object.values(GRAPHS[key].nodes).reduce((sum, count) => sum + count, 0));

        let i = 0;
        for (const node of nodes)
        {
            assert.deepEqual(animation.GetParameters(node.name), node.parameters.map(parameter => parameter.name));
            for (let j = 0; j < node.parameters.length; j++, i++)
            {
                const data = node.parameters[j], object = animation.parameters[i];
                assert.deepEqual([ object.GetNodeName(), object.GetName(), object.GetValue() ], [ node.name, data.name, Math.fround(data.value) ]);
                assert.equal(animation.GetParameterIndexByName(node.name, data.name), j);
                assert.equal(animation.GetParameter(node.name, j), Math.fround(data.value));
                assert.equal(animation.GetParameterByName(node.name, data.name), Math.fround(data.value));
                assert.deepEqual(animation.GetParameterRange(node.name, data.name), [ data.min, data.max ]);
            }
            assert.equal(animation.GetParameterIndexByName(node.name, "no such parameter"), -1);
            assert.deepEqual(animation.GetParameterRange(node.name, "no such parameter"), []);
        }
    });
}

test("the creator graphs' Controls defaults and ranges; the speech graphs' Visemes", { skip }, async t =>
{
    for (const key of [ "fc", "mc" ])
    {
        const { animation } = await Instantiated(t, key);
        assert.equal(animation.GetParameterByName("Controls", "EmotionsAmount"), 0.5, key);
        assert.equal(animation.GetParameterByName("Controls", "BreathingAmount"), 1, key);
        assert.deepEqual(animation.GetParameterRange("Controls", "HeadYaw"), [ -1, 1 ], key);
    }
    for (const key of [ "fs", "ms" ])
    {
        const { animation } = await Instantiated(t, key);
        assert.deepEqual(animation.GetParameters("Visemes"), VISEMES, key);
        for (const name of VISEMES)
        {
            assert.equal(animation.GetParameterByName("Visemes", name), 0, key + " " + name);
            assert.deepEqual(animation.GetParameterRange("Visemes", name), [ 0, 1 ], key + " " + name);
        }
    }
});

test("SetParameter then GetParameter; the parameter object keeps its own value", { skip }, async t =>
{
    const { animation } = await Instantiated(t, "fs");
    const index = animation.GetParameterIndexByName("Visemes", "OY");

    animation.SetParameter("Visemes", index, 0.3);
    assert.equal(animation.GetParameter("Visemes", index), Math.fround(0.3));
    assert.equal(animation.GetParameterByName("Visemes", "OY"), Math.fround(0.3));
    assert.equal(ParameterObject(animation, "Visemes", "OY").value, 0);

    animation.RequestParameter("Visemes", index, 0.7);
    assert.equal(animation.GetParameter("Visemes", index), Math.fround(0.7));
});

test("quirk (Tr2GStateAnimation.cpp:1052-1065, 663, 689): the frame's push overwrites a request with the object's value", { skip }, async t =>
{
    t.mock.method(Tr2Renderer, "GetAnimationTime", () => 1);
    const { animation } = await Instantiated(t, "fc");

    animation.RequestParameterByName("Controls", "EmotionsAmount", 0);
    assert.equal(animation.GetParameterByName("Controls", "EmotionsAmount"), 0);
    assert.equal(ParameterObject(animation, "Controls", "EmotionsAmount").value, 0.5);

    animation.PrePhysicsAnimation(0, null);
    assert.equal(animation.GetParameterByName("Controls", "EmotionsAmount"), 0.5);

    // A name the node lacks requests nothing (cpp:688).
    animation.RequestParameterByName("Controls", "no such parameter", 0.25);
    animation.PrePhysicsAnimation(0, null);
    assert.equal(animation.GetParameterByName("Controls", "EmotionsAmount"), 0.5);
});

test("PrePhysicsAnimation pushes each object's value, including one a value binding wrote", { skip }, async t =>
{
    t.mock.method(Tr2Renderer, "GetAnimationTime", () => 2.5);
    const { animation } = await Instantiated(t, "fc");

    ParameterObject(animation, "Controls", "HeadYaw").SetValue(-0.75);

    // A curve set drives a parameter through a binding to its value (Tr2GStateParameter.h:13-15).
    const source = new Tr2FloatParameter();
    source.value = 0.25;
    const binding = new TriValueBinding();
    binding.SetSource("value", source);
    binding.SetDestination("value", ParameterObject(animation, "Controls", "BreathingAmount"));
    binding.Initialize();
    assert.equal(binding.CopyValue(), true);
    assert.equal(ParameterObject(animation, "Controls", "BreathingAmount").value, 0.25);

    // Not before the frame: the graph still holds the defaults.
    assert.equal(animation.GetParameterByName("Controls", "HeadYaw"), 0);
    assert.equal(animation.GetParameterByName("Controls", "BreathingAmount"), 1);

    animation.PrePhysicsAnimation(0, null);
    assert.equal(animation.GetParameterByName("Controls", "HeadYaw"), -0.75);
    assert.equal(animation.GetParameterByName("Controls", "BreathingAmount"), 0.25);
    assert.equal(animation._last_gstate_time, 2.5);
});

test("ResetParamsToDefault restores every object and graph value", { skip }, async t =>
{
    const { animation, nodes } = await Instantiated(t, "ms");

    for (let i = 0; i < animation.parameters.length; i++) animation.parameters[i].SetValue(i + 2);
    for (const node of nodes) for (let j = 0; j < node.parameters.length; j++) animation.SetParameter(node.name, j, -5);

    animation.ResetParamsToDefault();

    let i = 0;
    for (const node of nodes)
    {
        for (let j = 0; j < node.parameters.length; j++, i++)
        {
            assert.equal(animation.parameters[i].value, Math.fround(node.parameters[j].value), node.name + "." + node.parameters[j].name);
            assert.equal(animation.GetParameter(node.name, j), Math.fround(node.parameters[j].value));
        }
    }
});

test("a second InstantiateCharacter keeps the existing objects and their values, and the graph starts at its defaults", { skip }, async t =>
{
    t.mock.method(Tr2Renderer, "GetAnimationTime", () => 3);
    const { animation, nodes } = await Instantiated(t, "fs");
    const objects = [ ...animation.parameters ];
    ParameterObject(animation, "Emotions", "Joy").SetValue(0.8);
    animation.SetParameter("Emotions", animation.GetParameterIndexByName("Emotions", "Joy"), 0.9);

    animation.InstantiateCharacter(nodes);

    assert.equal(animation.parameters.length, objects.length);
    for (let i = 0; i < objects.length; i++) assert.equal(animation.parameters[i], objects[i]);
    assert.equal(animation._gStateParameterDefaultList.length, objects.length);
    assert.equal(ParameterObject(animation, "Emotions", "Joy").value, 0.8);
    assert.equal(animation.GetParameterByName("Emotions", "Joy"), 0);

    // The next frame pushes the kept value into the new instance; a reset restores the default.
    animation.PrePhysicsAnimation(0, null);
    assert.equal(animation.GetParameterByName("Emotions", "Joy"), Math.fround(0.8));
    animation.ResetParamsToDefault();
    assert.equal(ParameterObject(animation, "Emotions", "Joy").value, 0);
    assert.equal(animation.GetParameterByName("Emotions", "Joy"), 0);
});

test("animationEnabled false, or no instance yet: PrePhysicsAnimation leaves the time and the graph untouched", { skip }, async t =>
{
    let clock = 4;
    t.mock.method(Tr2Renderer, "GetAnimationTime", () => clock);

    const unbound = new Tr2GStateAnimation();
    assert.equal(unbound.IsInitialized(), false);
    unbound.PrePhysicsAnimation(0, null);
    assert.equal(unbound._last_gstate_time, 0);

    const { animation } = await Instantiated(t, "mc");
    animation.PrePhysicsAnimation(0, null);
    assert.equal(animation._last_gstate_time, 4);

    animation.animationEnabled = false;
    clock = 5;
    ParameterObject(animation, "Controls", "EyesYaw").SetValue(0.5);
    animation.PrePhysicsAnimation(0, null);
    assert.equal(animation._last_gstate_time, 4);
    assert.equal(animation.GetParameterByName("Controls", "EyesYaw"), 0);

    animation.animationEnabled = true;
    animation.PrePhysicsAnimation(0, null);
    assert.equal(animation._last_gstate_time, 5);
    assert.equal(animation.GetParameterByName("Controls", "EyesYaw"), 0.5);
});

test("the state doors stay unbuilt and say so", () =>
{
    const animation = new Tr2GStateAnimation();
    for (const door of [ "RequestChangeToState", "ForceChangeToState", "StartTransitionByName", "GetActiveMachineElementName",
        "GetTopLevelNodeNames", "GetTopLevelStateNodeNames", "GetStartStateIdx", "SetStartStateIdx", "SetStartStateByName" ])
    {
        assert.throws(() => animation[door]("x"), new RegExp("Tr2GStateAnimation." + door + " is not implemented"));
    }
});
