import { prepareResourceFixture } from "../support/resourceFixtures.js";
import test from "node:test";
import assert from "node:assert/strict";
import { Tr2Controller, Tr2StateMachine, Tr2StateMachineState, Tr2StateMachineTransition, Tr2GrannyAnimation, Tr2TextureAnimationParameter, CjsControllerExpressionProgram } from "../../npm/dist/trinity/index.js";
import { blue } from "../../npm/dist/blue/index.js";
import { TriGeometryRes, TriGrannyRes } from "../../npm/dist/trinity/resources/index.js";
import { StubResMan } from "../support/stubResMan.js";

test("blank transition conditions are invalid without changing other expression defaults", () =>
{
  assert.equal(CjsControllerExpressionProgram.Compile("").IsValid(), true);
  const machine = new Tr2StateMachine();
  machine.Link(new Tr2Controller());
  const source = { GetStateMachine: () => machine };
  for (const [condition, expected] of [["", false], ["   ", false], ["1", true]])
  {
    const transition = new Tr2StateMachineTransition();
    transition.condition = condition;
    // m_evaluator compiles the condition at Link (Tr2StateMachineTransition.cpp:48).
    transition.Link(source);
    assert.equal(transition.IsConditionValid(), expected, condition);
  }
});

test("state unlink clears the accumulated transition mask", () =>
{
  const state = new Tr2StateMachineState();
  // The uint64 mask is a { lo, hi } record of 32-bit halves.
  state.transitions = [{ GetVariableMask: () => ({ lo: 4, hi: 0 }), Link() {}, Unlink() {} }];
  state.Link({ GetController: () => null });
  assert.deepEqual(state._transitionVariableMask, { lo: 4, hi: 0 });
  state.Unlink();
  assert.deepEqual(state._transitionVariableMask, { lo: 0, hi: 0 });
});

test("state-machine self-loop guard follows Carbon's current-before-next counting", () =>
{
  let starts = 0;
  let updates = 0;
  const state = {
    Link() {},
    Start()
    {
      starts++;
    },
    Update()
    {
      updates++;
      return state;
    }
  };
  const machine = new Tr2StateMachine();
  machine.states = [state];
  machine.startState = state;
  machine.Link({});
  machine.Start();
  // Native: initial Start, 11 uncounted hops, 19 accepted counted hops.
  assert.equal(starts, 31);
  assert.equal(updates, 31);
});

test("owned Granny paths refresh while borrowed and explicit resources retain ownership", () =>
{
  const pathA = "res:/tests/animation-lifecycle/a.gr2";
  const pathB = "res:/tests/animation-lifecycle/b.gr2";
  const decoded = path =>
  {
    const resource = new TriGrannyRes();
    resource.path = path;
    resource.ext = "raw";
    resource._grannyFile = { models: [] };
    return resource;
  };
  const first = decoded(pathA);
  const second = decoded(pathB);
  const previous = blue.resMan;
  blue.resMan = new StubResMan(path => (path === pathA ? first : second));
  prepareResourceFixture(first);
  prepareResourceFixture(second);
  try
  {
    const animation = new Tr2GrannyAnimation();
    animation.resPath = pathA;
    assert.equal(animation.grannyRes, first);
    animation.resPath = pathB;
    assert.equal(animation.grannyRes, second);
    animation.resPath = "";
    assert.equal(animation.grannyRes, null);
    animation.SetGrannyResource(first);
    animation.Initialize();
    assert.equal(animation.grannyRes, first);
    // Borrowed geometry is a real, loaded TriGeometryRes read from a .gr2: it
    // answers its granny file through GetGrannyInfo. The revision marks the
    // payload as a decoded granny graph, as the gr2 reader's is.
    const borrowed = new TriGeometryRes();
    borrowed.ReadGrannyFile({ models: [], grannyFileFormatRevision: 7 });
    prepareResourceFixture(borrowed);
    animation.resPath = pathB;
    animation.SetSharedGeometryRes(borrowed);
    assert.equal(animation.resPath, "");
    animation.resPath = pathB;
    assert.ok(animation.GetSharedGeometryRes() === borrowed, "borrowed geometry stays bound");
    animation.SetSharedGeometryRes(null);
    assert.equal(animation.GetSharedGeometryRes(), null);
    assert.equal(animation.resPath, "");
  }
  finally
  {
    blue.resMan = previous;
  }
});

test("texture animation changes notify every registered material occurrence", () =>
{
  const parameter = new Tr2TextureAnimationParameter();
  let notifications = 0;
  const material = {
    ResourceChanged()
    {
      notifications++;
    },
    MarkConstantBuffersDirty()
    {
      assert.fail("native hook does not dirty constant buffers");
    }
  };
  parameter.OnAddedToMaterial(material);
  parameter.OnAddedToMaterial(material);
  parameter.OnModified("channel");
  assert.equal(notifications, 0);
  parameter.OnModified("animation");
  assert.equal(notifications, 2);
  parameter.OnRemovedFromMaterial(material);
  parameter.OnModified("animation");
  assert.equal(notifications, 3);
  parameter.OnRemovedFromMaterial(material);
  parameter.OnModified("animation");
  assert.equal(notifications, 3);
});

test("each update renews the resources a controller samples, every one, decoded data passed over", () =>
{
  const make = () =>
  {
    // Carbon's primary and secondaries are TriGrannyResPtrs (Tr2GrannyAnimation.h:179-180).
    const resource = new TriGrannyRes();
    prepareResourceFixture(resource);
    resource.asked = 0;
    const keepAlive = resource.KeepAlive.bind(resource);
    resource.KeepAlive = () => { resource.asked += 1; return keepAlive(); };
    return resource;
  };
  const rig = make(), clip = make(), other = make();
  const animation = new Tr2GrannyAnimation();
  animation.SetGrannyResource(rig);
  animation.SetSecondaryGrannyResource("res:/tests/renew/clip.gr2", clip);
  animation.SetSecondaryGrannyResource("res:/tests/renew/other.gr2", other);
  animation.SetSecondaryGrannyResource("res:/tests/renew/data.gr2", { animations: [] });
  for (const resource of [ rig, clip, other ]) resource.asked = 0;
  animation.Update(0.016);
  assert.deepEqual([ rig.asked, clip.asked, other.asked ], [ 1, 1, 1 ]);
});
