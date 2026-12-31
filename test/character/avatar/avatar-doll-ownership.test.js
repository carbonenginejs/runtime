// The avatar owns the doll it shows (`CjsAvatar._front`, a described member): the desMan's claims pass, which walks
// Blue's scene list, reaches through an avatar in an interior scene to the doll and what its slots built, so an object
// only a slot holds is not ended when a list lets it go; the doll still ends what a slot built when the slot leaves,
// and the avatar's ending ends the doll through member release. The doll ends the render jobs it handed out once they
// have run; a composed output's render target, which only its texture holds, outlives them.
import test from "node:test";
import assert from "node:assert/strict";
import { blue, IRoot, BlueList } from "../../../npm/dist/blue/index.js";
import { meta, type, be } from "../../../npm/dist/blue/exposure/index.js";
import { ClassInfo } from "../../../npm/dist/blue/exposure/ClassInfo.js";
import { CjsAvatar, CjsAvatarCompositor, CjsAvatarDataGeneric, CjsAvatarDataOutput, CjsAvatarDoll, CjsAvatarDollSlot, Tr2InteriorScene } from "../../../npm/dist/character/index.js";
import { Tr2SkinnedModel } from "../../../npm/dist/character/trinity/trinityCore/Tr2SkinnedModel.js";
import { Tr2Mesh } from "../../../npm/dist/trinity/core/mesh/Tr2Mesh.js";
import { TriRenderJob } from "../../../npm/dist/trinity/index.js";
import { CjsGraphState } from "../../../npm/dist/blue/exposure/graph/CjsGraphState.js";
import { listHolders } from "../../support/listMembers.js";
import { runDesManUntil } from "../../support/claimsRounds.js";

const boundList = listHolders({ IRoot, BlueList, ClassInfo, meta, type, be });

// The claims pass reads Blue's scene list; the test runs a claims round, then the desMan's Tick (pending deletes).
await blue.desMan.Initialize(blue);

const { ACTIVE, DESTRUCTED } = CjsGraphState.State;
const state = object => object.__cjs ? object.__cjs.state : ACTIVE;

test("an object only the avatar's doll holds survives the claims pass; the doll ends it when its slot leaves, and the avatar's ending ends the doll", () =>
{
    const scene = new Tr2InteriorScene();
    const avatar = new CjsAvatar();
    const doll = new CjsAvatarDoll();
    doll.model = new Tr2SkinnedModel();
    const slot = new CjsAvatarDollSlot();
    const mesh = new Tr2Mesh();
    slot.built.push(mesh);
    doll.SetSlot("body", slot);
    avatar.SetFrontDoll(doll);
    scene.AddDynamic(avatar);

    // A list ends the mesh: it waits for the claims pass, which finds the doll's slot holding it.
    const list = boundList(Tr2Mesh);
    list.Append(mesh);
    list.DestructItem(mesh);
    assert.equal(state(mesh), CjsGraphState.State.PENDING, "ending it through the list queues the mesh");
    blue.desMan.ProcessClaims();
    blue.desMan.ProcessPendingDeletes();
    assert.equal(state(mesh), ACTIVE, "the claims pass reaches the mesh through the avatar's doll");

    // The slot leaves: the doll ends what it built (CjsAvatarDoll._EndSlot).
    doll.SetSlot("body", new CjsAvatarDollSlot());
    assert.equal(state(mesh), DESTRUCTED, "the doll ends what a slot that left built");

    // The avatar's ending ends the doll it owns, through member release.
    avatar.Destruct();
    blue.desMan.ProcessClaims();
    blue.desMan.ProcessPendingDeletes();
    assert.equal(state(doll), DESTRUCTED, "the avatar's ending ends its doll");
    scene.Destruct();
});

test("the doll's model is the avatar's (visualModel): ending the doll leaves it, ending the avatar ends it", () =>
{
    const avatar = new CjsAvatar();
    const doll = new CjsAvatarDoll();
    const model = doll.model = new Tr2SkinnedModel();
    avatar.SetFrontDoll(doll);
    assert.equal(avatar.visualModel, model);

    doll.Destruct();
    assert.equal(model.IsDestructed(), false, "the doll does not own its model");

    avatar.Destruct();
    runDesManUntil(blue.desMan, () => model.IsPendingDestruct());
    assert.equal(model.IsDestructed(), true, "the avatar's visualModel ends it");
});

test("the doll ends its jobs once they have run, and a composed output's render target outlives them, with mips or without", () =>
{
    const scene = new Tr2InteriorScene();
    const avatar = new CjsAvatar();
    const doll = new CjsAvatarDoll();
    avatar.SetFrontDoll(doll);
    scene.AddDynamic(avatar);

    const once = boundList(TriRenderJob), generic = new CjsAvatarDataGeneric(), jobs = [];
    for (const mips of [ false, true ])
    {
        const output = new CjsAvatarDataOutput();
        output.name = mips ? "mipped" : "plain";
        output.mips = mips;
        doll.SetTarget(output.name, CjsAvatarCompositor.createTarget(64, 64, mips));
        jobs.push(CjsAvatarCompositor.getJob(doll, generic, output, [], []));
        once.Append(jobs.at(-1));
        doll.AddRunningJob(jobs.at(-1));
    }
    const steps = jobs.flatMap(job => job.steps.slice());

    // The jobs run, and the render jobs let go of them, as Tr2RenderJobs.Run does (Tr2RenderJobs.cpp:47-69).
    for (const job of jobs) job.status = TriRenderJob.Status.RJ_DONE;
    once.Remove(-1);
    assert.equal(jobs.some(job => job.IsDestructed()), false, "letting go of a job does not end it");

    // The doll, their last holder, ends them once none is still to run; their steps, then what they own, follow.
    doll.IsComposed();
    assert.equal(jobs.every(job => job.IsDestructed()), true, "the doll ends the jobs that have run");
    runDesManUntil(blue.desMan, () => blue.desMan._pendingCount > 0);
    assert.equal(steps.every(step => step.IsDestructed()), true, "the jobs' steps have ended");
    for (const texture of doll.targets) assert.equal(texture.wrappedRenderTarget.IsDestructed(), false, `the ${texture.name} output's target stays`);

    avatar.Destruct();
    scene.Destruct();
});
