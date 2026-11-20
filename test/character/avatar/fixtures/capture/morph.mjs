// Captures the old side of morph.test.js's "the new bake writes today's controller's vertices on the same inputs,
// corrections on and off (B-01)": today's `CjsPaperDollMorphController` (over a `CjsPaperDollInstance`, with today's
// library installed for its corrections) bakes the male default doll's morph sources on the inputs the test hands it,
// corrections on and then off. The inputs come from the avatar as the test reads them; the answer is each baked mesh's
// LOD 0 vertex upload, as its byte length and SHA-256, and the meshes the old controller baked.
//
// Needs tools-core (CJS_TOOLS_SERVER, default http://127.0.0.1:5510); the build is the one the service calls latest.
// Run from the runtime folder: node test/character/avatar/fixtures/capture/morph.mjs
import { createHash } from "node:crypto";
import {
    CjsAvatarController, CjsAvatarDataMgr, CjsAvatarFactory, CjsCharacterFactory, CjsCharacterLibraryManager,
    CjsPaperDollInstance, CjsPaperDollMorphController
} from "../../../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache } from "../../../../../npm/dist/blue/index.js";
import { installBlueServices } from "../../../../../npm/dist/blue/blue.js";
import { Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer, TriDevice, trinity } from "../../../../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../../../../npm/dist/trinityal/index.js";
import { Tr2Mesh } from "../../../../../npm/dist/trinity/core/mesh/Tr2Mesh.js";
import { Tr2SuballocatedBufferAllocation } from "../../../../../npm/dist/trinity/core/device/Tr2SuballocatedBuffer/Tr2SuballocatedBufferAllocation.js";
import { Tr2SkinnedModel } from "../../../../../npm/dist/character/trinity/trinityCore/Tr2SkinnedModel.js";
import { configureResourceManager } from "../../../../support/configuredResMan.js";
import "../../../../support/frameLoop.js";
import { clientResources } from "../../../../support/clientResources.js";
import { WriteFixture } from "./fixture.mjs";

const resources = await clientResources();
if (resources.skip) throw new Error(resources.skip);
const base = (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;
const index = (await (await fetch(base + "/app/resfileindex.txt")).text()).split("\n").filter(line => line.startsWith("res:/graphics/character/"));
const cache = new RemoteFileCache();
cache.AddFileIndex(index.join("\n"));
const paths = new BluePaths();
paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));
const resMan = new BlueResMan({ autoPurgePolicy: false, source: { Read: path => resources.Read(path) } });
await configureResourceManager(resMan);
resMan.linkExpirySeconds = 1;
installBlueServices({ paths, resMan, characterLibrary: new CjsCharacterLibraryManager() }, false);
CjsCharacterFactory.registerObjectBuilders(resMan);

// Carbon's stub backend and a device (the test's `Device`).
TriDevice._resourcesRegistered = [];
TriDevice._registeredGenerations = [];
const context = Tr2RenderContext_GetMainThreadRenderContext(), al = new Tr2RenderContextALStub();
al.CreateDevice({ mode: { width: 64, height: 64 } });
context.SetRenderContextAL(al);
Tr2Renderer.IsResourceCreationAllowed = () => true;
Tr2Renderer.prepareDeviceResources();
const device = new TriDevice();
device.SetRenderJobs(new Tr2RenderJobs());
trinity.device = device;

// The last bytes written into each geometry allocation (the test's `Uploads`).
const written = new Map(), Update = Tr2SuballocatedBufferAllocation.prototype.Update;
Tr2SuballocatedBufferAllocation.prototype.Update = function (data, ...rest)
{
    written.set(this, new Uint8Array(data.buffer, data.byteOffset, data.byteLength).slice());
    return Update.call(this, data, ...rest);
};

// The male default doll, good (the test's `Default`).
const sex = "male", mgr = new CjsAvatarDataMgr();
mgr.SetData(CjsAvatarDataMgr.shippedData());
const factory = new CjsAvatarFactory();
factory.SetDataMgr(mgr);
const controller = new CjsAvatarController();
controller.SetFactory(factory);
const avatar = await controller.LoadDefault(sex), doll = avatar.GetFrontDoll();
for (let i = 0; !doll.IsGood(); i++)
{
    if (i > 12000) throw new Error("the doll never became good");
    device._PreparePendingResources();
    await new Promise(resolve => setTimeout(resolve, 5));
}

// The inputs, as the test reads them.
const generic = mgr.GetGenericData(), facts = generic.sexes.find(value => value.name === sex);
const definition = controller.GetDefinition(), archetype = definition.GetPart("archetype");
const morphTarget = mgr.GetBloodlineData(sex, facts.root + archetype.option).morphTarget;
const fitting = factory.ApplyRules(definition).fitting.weights;
const defaults = Object.fromEntries(facts.defaultMorphs.map(entry => [ entry.name, entry.value ]));
const sculpt = { fatShape: 1 };
const sources = [];
for (const [ name, slot ] of doll._slots)
{
    for (const entry of slot.geometry.values())
    {
        if (!doll._IsMorphSource(entry)) continue;
        const morphs = doll._morphBakes.get(entry.path).morphs;
        if (morphs.meshes.some(mesh => slot.built.length === 1 && mesh.geometry === slot.built[0])) sources.push({ path: name, morphs });
    }
}

// Today's controller over bare meshes of the same files and indices.
const instance = new CjsPaperDollInstance(), models = [];
for (const source of sources)
{
    const model = new Tr2SkinnedModel();
    for (const mesh of source.morphs.meshes)
    {
        const bare = new Tr2Mesh();
        bare.name = mesh.name;
        bare.meshIndex = mesh.meshIndex;
        bare.geometryResPath = mesh.geometryResPath;
        model.meshes.push(bare);
    }
    models.push({ role: "body", model });
}
const old = new CjsPaperDollMorphController(context, instance, new Map([ [ "archetype", morphTarget ] ]), { checkActive() {} });
const preparing = old.Prepare(models);
for (let settled = false; !settled;)
{
    device._PreparePendingResources();
    settled = await Promise.race([ preparing.then(() => true), new Promise(resolve => setTimeout(() => resolve(false), 5)) ]);
}
old.Apply(archetype.strength, "archetype", sculpt, defaults);
old.SetFitting(fitting);

/** Each mesh the old controller baked: its file, name and index, and its LOD 0 upload's length and digest. */
function Bakes()
{
    return instance.GetMorphEntries().map(entry =>
    {
        const bytes = written.get(entry.geometry.GetMeshLod__LodIndex(entry.mesh.meshIndex, 0).vertexAllocation);
        if (bytes === undefined) throw new Error(entry.mesh.geometryResPath + " " + entry.mesh.name + ": the allocation was not written");
        return {
            path: entry.mesh.geometryResPath, name: entry.mesh.name, meshIndex: entry.mesh.meshIndex,
            byteLength: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex")
        };
    });
}
const on = Bakes(), weightCorrection = old.HasWeightCorrection();
old.SetWeightCorrection(false);
const off = Bakes();

WriteFixture("morph", "old-bake", {
    capturedFrom: [ "CjsPaperDollMorphController (Prepare, Apply, SetFitting, SetWeightCorrection, HasWeightCorrection) over CjsPaperDollInstance, "
        + "CjsCharacterLibraryManager installed for its corrections" ],
    script: "test/character/avatar/fixtures/capture/morph.mjs", clientBuild: resources.build
}, {
    sex, inputs: { archetype: archetype.option, strength: archetype.strength, morphTarget, sculpt, defaults, fitting },
    sources: sources.map(source => source.path), weightCorrection, correctionsOn: on, correctionsOff: off
});
avatar.Destruct();
resMan.Clear();
process.exit(0);
