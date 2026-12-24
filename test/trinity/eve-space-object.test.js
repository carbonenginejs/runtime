import { EveChildContainer } from "../../npm/dist/trinity/eve/child/EveChildContainer.js";
import { RawData } from "../../npm/dist/trinity/core/rawData/RawData.js";
import { Tr2Light } from "../../npm/dist/trinity/eve/lights/Tr2Light.js";
import { Tr2Controller } from "../../npm/dist/trinity/controllers/Tr2Controller.js";
import { ITr2SoundEmitterOwner } from "../../npm/dist/trinity/eve/ITr2SoundEmitterOwner.js";
import { ITr2CurveSetOwner } from "../../npm/dist/trinity/curves/ITr2CurveSetOwner.js";
import test from "node:test";
import { ITr2AudEmitter } from "../../npm/dist/audio/trinity/trinityAudioApi/ITr2AudEmitter.js";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { mat4 } from "../../npm/dist/global/math/mat4.js";
import { UpdateContext, FixedFrustum } from "../support/eveUpdateContext.js";
import { BLUELISTEVENT } from "../../npm/dist/global/consts/index.js";
import { meta, type } from "../../npm/dist/blue/exposure/index.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { VarEntry } from "../../npm/dist/blue/exposure/VarEntry.js";
import { EDITFLAGS } from "../../npm/dist/blue/exposure/consts/index.js";
import { classRows } from "../support/classRows.js";
import { BeClasses, getRegisteredConstructor } from "../../npm/dist/blue/exposure/registry.js";
import { blue } from "../../npm/dist/blue/index.js";
import { Tr2GrannyAnimation } from "../../npm/dist/trinity/core/animation/Tr2GrannyAnimation.js";
import { Tr2Mesh,
  EveComponentRegistry,
  EveEffectRoot2,
  EveEntity,
  EveImpactOverlay,
  EveLocatorSets,
  EveLocator2,
  EvePlanet,
  EveRootTransform,
  EveSpaceObjectChild,
  EveSpaceObject2,
  EveSpriteSet,
  EveUpdateContext,
  Tr2RenderContext,
  Tr2Lod,
  TriObserverLocal
} from "../../npm/dist/trinity/index.js";
import { EveChildInheritProperties } from "../../npm/dist/trinity/eve/child/EveChildInheritProperties.js";
import { ITr2Controller } from "../../npm/dist/trinity/controllers/ITr2Controller/ITr2Controller.js";
import { IEveInheritPropertiesOwner } from "../../npm/dist/trinity/eve/IEveInheritPropertiesOwner.js";
import { EveChildMesh } from "../../npm/dist/trinity/eve/child/EveChildMesh.js";
import { vec3 } from "../../npm/dist/global/math/vec3.js";
import { vec4 } from "../../npm/dist/global/math/vec4.js";
import { CcpStatistics } from "../../npm/dist/global/statistics/CcpStatistics.js";
import { withMethods } from "../support/withMethods.js";
const { fieldRow, memberRows } = classRows(ClassInfo);

// Records nominal secondary-base identities; implementations come from Base or the fixture itself. A C++ subclass
// exposes itself with its own block: its MAP_INTERFACE entries, and EXPOSURE_CHAINTO for its parent's table
// (BlueExposureMacros.h:136-138, 171-175); a JavaScript parent's table is not its own.
function WithInterfaces(Base, ...Interfaces)
{
  // Named for the record its declaration makes.
  const Composed = class extends Base { static className = `With${Interfaces.map(Interface => Interface.className).join("")}`; };
  meta.define({ name: Composed.className, inherit: [ ...Interfaces ], interfaces: [ ...Interfaces ], chainTo: Base })(Composed);
  return Composed;
}


const assertVecNear = (actual, expected, epsilon = 1e-6) =>
{
  assert.equal(actual.length, expected.length);
  for (let index = 0; index < expected.length; index++)
  {
    assert.ok(Math.abs(actual[index] - expected[index]) <= epsilon,
      `component ${index}: expected ${expected[index]}, received ${actual[index]}`);
  }
};

test("EveRootTransform returns its authored Carbon bounding radius", () =>
{
  const root = new EveRootTransform();
  assert.equal(root.GetBoundingSphereRadius(), -1);
  root.boundingSphereRadius = 42.5;
  assert.equal(root.GetBoundingSphereRadius(), 42.5);
  assert.equal(getRegisteredConstructor("EveRootTransform"), EveRootTransform);
  assert.equal(existsSync(new URL("../../src/trinity/generated/eve/spaceObject/EveRootTransform.js", import.meta.url)), false);
});

test("EveRootTransform evaluates detached curves and implements Carbon targetable behavior", () =>
{
  const root = new EveRootTransform();
  root.boundingSphereRadius = 4;
  root.translationCurve = { GetValueDotAt__Ticks(_time, out) { return out; },
    Update__Ticks(time, out)
    {
      assert.equal(time, 3);
      out.set([10, 20, 30]);
    }
  };
  root.modelTranslationCurve = {
    Update__Ticks(time, out)
    {
      assert.equal(time, 3);
      out.set([1, 0, 0]);
    }
  };

  const context = new EveUpdateContext();
  context.SetTime(3);
  assert.equal(root.UpdateSyncronous(context), true);
  root.UpdateViewDependentData({
    GetFrustum()
    {
      return null;
    },
    renderContext: new Tr2RenderContext()
  });
  assertVecNear(root.worldTransform.slice(12, 15), [11, 20, 30]);
  assert.equal(root.GetDamageLocatorCount(), 0);
  const target = new Float32Array(3);
  assert.equal(root.GetDamageLocatorPosition(0, true, target), true);
  assertVecNear(target, [11, 20, 30]);
  assert.equal(root.GetDamageLocatorDirection(0, true, target), true);
  assertVecNear(target, [0, 1, 0]);
  assert.equal(root.GetImpactPosition(0, null, [11, 20, 30], 0.1, target), true);
  assert.equal(root.GetRadius(), 4);
  assert.equal(root.CreateImpact(0, [0, 1, 0], 1, 1), -1);
  assert.equal(root.UpdateImpact(target, [0, 1, 0], 0), false);
  assert.equal(root.HasImpactConfigurationShield(), false);
  assertVecNear(root.GetMissPosition([11, 21, 30], [11, 21, 20], target), [11, 24.5, 30]);
});

test("EveEffectRoot2 owns Carbon effect transforms, lifecycle, LOD, and target surface", () =>
{
  const effect = new EveEffectRoot2();
  const calls = [];
  const controller = {
    linked: false,
    IsLinked()
    {
      return this.linked;
    },
    Link(owner)
    {
      this.linked = true;
      calls.push(["link", owner]);
    },
    Update(frequency)
    {
      calls.push(["controller-update", frequency]);
    },
    SetVariable(name, value)
    {
      calls.push(["controller-variable", name, value]);
    },
    HandleEvent(name)
    {
      calls.push(["controller-event", name]);
    },
    Start()
    {
      calls.push(["controller-start"]);
    }
  };
  const curveSet = {
    name: "impact",
    Update__RealTimeSimTime(realTime, simTime)
    {
      calls.push(["curve-update", realTime, simTime]);
    },
    Play()
    {
      calls.push(["curve-play"]);
    },
    Stop()
    {
      calls.push(["curve-stop"]);
    },
    ResetTimeRange()
    {
      calls.push(["curve-reset"]);
    },
    PlayTimeRange(name)
    {
      calls.push(["curve-range", name]);
    },
    GetName()
    {
      return this.name;
    },
    GetMaxCurveDuration()
    {
      return 3;
    },
    GetRangeDuration(name)
    {
      return name === "burst" ? 2 : 0;
    }
  };
  const child = {
    name: "visual",
    GetName()
    {
      return this.name;
    },
    SetOwner(owner)
    {
      this.owner = owner;
    },
    UpdateSyncronous(context, params)
    {
      calls.push(["child-sync", context, params]);
    },
    UpdateAsyncronous(context, params)
    {
      calls.push(["child-async", context, params]);
    },
    UpdateVisibility(context, parentTransform, lod)
    {
      calls.push(["child-visibility", context, parentTransform, lod]);
    },
    ChangeLOD(lod)
    {
      calls.push(["child-lod", lod]);
    },
    GetRenderables(out)
    {
      out.push("visual");
    },
    SetControllerVariable(name, value)
    {
      calls.push(["child-variable", name, value]);
    },
    HandleControllerEvent(name)
    {
      calls.push(["child-event", name]);
    },
    StartControllers()
    {
      calls.push(["child-start"]);
    },
    SetProceduralContainerVariable(name, value)
    {
      calls.push(["child-procedural", name, value]);
    },
    PlayAllCurveSets()
    {
      calls.push(["child-play"]);
    },
    StopAllCurveSets()
    {
      calls.push(["child-stop"]);
    },
    PlayCurveSet(name, rangeName)
    {
      calls.push(["child-play-set", name, rangeName]);
    },
    StopCurveSet(name)
    {
      calls.push(["child-stop-set", name]);
    },
    UpdateCurveSet(name, time)
    {
      calls.push(["child-update-set", name, time]);
    },
    GetCurveSetDuration(name)
    {
      return name === "impact" ? 5 : 0;
    },
    GetRangeDuration(name, rangeName)
    {
      return name === "impact" && rangeName === "burst" ? 4 : 0;
    }
  };
  effect.controllers.push(controller);
  effect.curveSets.push(curveSet);
  Object.setPrototypeOf(child, ITr2CurveSetOwner.prototype);
  effect.effectChildren.push(child);
  effect.observers.push({
    SetParentBall(ball)
    {
      calls.push(["observer-ball", ball]);
    },
    Update(transform)
    {
      calls.push(["observer", Array.from(transform.slice(12, 15))]);
    }
  });
  effect.translationCurve = { GetValueDotAt__Ticks(_time, out) { return out; },
    Update__Ticks(time, out)
    {
      assert.equal(time, 4);
      out.set([10, 0, 0]);
    }
  };
  effect.translation.set([0, 2, 0]);
  effect.boundingSphereCenter.set([1, 0, 0]);
  effect._boundingSphere[3] = 5;

  assert.equal(effect.Initialize(), true);
  assert.equal(child.owner, effect);
  assert.equal(calls[0][0], "link");
  assert.equal(calls[0][1], effect);
  const context = UpdateContext({ time: 4, highDetailThreshold: 100 });
  assert.equal(effect.UpdateSyncronous(context), true);
  const sync = calls.find(call => call[0] === "child-sync");
  assert.equal(sync[1], context);
  assert.equal(sync[2].spaceObjectParent, effect);
  assertVecNear(sync[2].localToWorldTransform.slice(12, 15), [10, 2, 0]);
  // EveEffectRoot2.cpp:209, 224: the observers and the effect children get the translation curve as the ball.
  assert.equal(calls.find(call => call[0] === "observer-ball")[1], effect.translationCurve);
  assert.equal(sync[2].ballPosition, effect.translationCurve);
  assert.equal(effect.UpdateAsyncronous(context), 0.5);
  assert.deepEqual(calls.find(call => call[0] === "controller-update"), ["controller-update", 0.5]);
  assert.deepEqual(calls.find(call => call[0] === "curve-update"), ["curve-update", 4, 4]);
  assert.equal(calls.find(call => call[0] === "child-async")[2].ballPosition, effect.translationCurve); // cpp:273

  effect.dynamicLOD = true;
  const visibilityContext = UpdateContext({
    mediumDetailThreshold: 40,
    lowDetailThreshold: 10,
    frustum: FixedFrustum({ pixelSize: 50 })
  });
  assert.equal(effect.UpdateVisibility(visibilityContext), true);
  assert.equal(effect.lodLevel, Tr2Lod.TR2_LOD_HIGH);
  const renderables = effect.GetRenderables__Impostors([], null);
  assert.deepEqual(renderables, ["visual"]);
  assert.deepEqual(calls.find(call => call[0] === "child-lod"), ["child-lod", Tr2Lod.TR2_LOD_HIGH]);

  const sphere = new Float32Array(4);
  assert.equal(effect.GetBoundingSphere(sphere), true);
  assertVecNear(sphere, [1, 0, 0, 5]);
  assertVecNear(effect.GetModelCenterWorldPosition(vec3.create()), [11, 2, 0]);
  assertVecNear(effect.GetWorldPosition(new Float32Array(3)), [10, 0, 0]);
  assert.equal(effect.GetDamageLocatorPosition(0, true, new Float32Array(3)), true);
  assert.equal(effect.GetImpactPosition(0, null, [10, 0, 0], 0.1, vec3.create()), true);
  assert.equal(effect.GetRadius(), 5);
  assert.equal(effect.GetCurveSetDuration("impact"), 5);
  assert.equal(effect.GetRangeDuration("impact", "burst"), 4);
  // Carbon memsets both records, then restores only the two neutral lanes, so a
  // dirty record handed back in comes out clean.
  const perObject = { vs: RawData.create("EveSpaceObjectVSData"), ps: RawData.create("EveSpaceObjectPSData") };
  effect.GetPerObjectStructs(perObject.vs, perObject.ps);
  perObject.vs.SetIndex("boneOffsets", 0, [ 9 ]);
  perObject.ps.Set("clipRadiusSq", [ 12 ]);
  perObject.vs.Set("shipData", [ 7, 7, 7, 7 ]);
  effect.GetPerObjectStructs(perObject.vs, perObject.ps);
  assert.equal(perObject.vs.GetIndex("boneOffsets", 0)[0], 0);
  assert.equal(perObject.ps.Get("clipRadiusSq")[0], 0);
  assertVecNear(perObject.vs.Get("shipData"), [0, 1, 0, 1]);
  assertVecNear(perObject.ps.Get("shipData"), [0, 1, 0, 1]);

  effect.Start();
  effect.Stop();
  effect.PlayCurveSet("impact", "burst");
  effect.StopCurveSet("impact");
  effect.UpdateCurveSet("impact", 6);
  effect.SetControllerVariable("Intensity", 0.75);
  effect.HandleControllerEvent("explode");
  effect.StartControllers();
  effect.SetProceduralContainerVariable("seed", 7);
  assert.equal(effect.GetEffectChildByName("visual"), child);
  assert.equal(calls.some(call => call[0] === "child-play"), true);
  assert.equal(calls.some(call => call[0] === "child-variable" && call[1] === "Intensity" && call[2] === 0.75), true);
  assert.equal(calls.some(call => call[0] === "child-event" && call[1] === "explode"), true);
  assert.equal(calls.some(call => call[0] === "child-procedural" && call[1] === "seed" && call[2] === 7), true);

  assert.equal(getRegisteredConstructor("EveEffectRoot2"), EveEffectRoot2);
  assert.equal(VarEntry.typeNameOf(fieldRow(EveEffectRoot2, "boundingSphereCenter")), "vec3");
  const radiusRow = memberRows(EveEffectRoot2).find(member => member.name === "boundingSphereRadius");
  assert.deepEqual([ radiusRow.key, radiusRow.index, VarEntry.typeNameOf(radiusRow), ((radiusRow.editFlags & EDITFLAGS.PERSIST) !== 0) ], [ "_boundingSphere", 3, "float32", true ], "the radius is the sphere's w (EveEffectRoot2_Blue.cpp:91)");
  assert.equal(existsSync(new URL("../../src/trinity/generated/eve/spaceObject/EveEffectRoot2.js", import.meta.url)), false);
  assert.equal(new EvePlanet() instanceof EveEffectRoot2, true);
});

test("EveChildInheritProperties owns Carbon's 44 enum-ordered color copies", () =>
{
  const blueFields = [
    "Primary", "Secondary", "Tertiary", "Black", "White", "Yellow", "Orange", "Red", "Blue", "Green",
    "Cyan", "Fire", "Hull", "Glass", "Reactor", "Darkhull", "Booster", "Killmark", "PrimaryLight",
    "SecondaryLight", "TertiaryLight", "WhiteLight", "PrimarySpotlight", "SecondarySpotlight",
    "TertiarySpotlight", "PrimaryHologram", "SecondaryHologram", "TertiaryHologram", "State0", "State1",
    "State2", "State3", "StateVulnerable", "StateInvulnerable", "PrimaryForcefield", "SecondaryForcefield",
    "PrimaryBanner", "PrimaryBillboard", "PrimaryFx", "SecondaryFx", "PrimaryWarpFx", "PrimaryAttackFx",
    "PrimarySiegeFx", "PrimaryDockedFx"
  ];
  const inheritProperties = new EveChildInheritProperties();
  for (const name of blueFields)
  {
    assert.equal(VarEntry.typeNameOf(fieldRow(EveChildInheritProperties, name)), "color", name);
  }
  assert.equal(fieldRow(EveChildInheritProperties, "colorSet"), null);

  const stored = inheritProperties.GetProperties();
  assert.equal(stored.length, 44);
  assert.equal(inheritProperties.GetProperties(), stored);
  assert.deepEqual(stored.map(color => Array.from(color)), Array.from({ length: 44 }, () => [0, 0, 0, 0]));

  const source = Array.from({ length: 44 }, (_value, index) => [index, index + 100, index + 200, index + 300]);
  inheritProperties.SetProperties(source);
  assert.equal(inheritProperties.GetProperties(), stored);
  for (let index = 0; index < source.length; index++)
  {
    assert.notEqual(stored[index], source[index]);
    assert.deepEqual(Array.from(stored[index]), source[index]);
  }

  assert.equal(stored[22], inheritProperties.PrimaryHologram);
  assert.equal(stored[25], inheritProperties.State0);
  assert.equal(stored[34], inheritProperties.PrimaryFx);
  assert.equal(stored[36], inheritProperties.PrimarySpotlight);
  assert.equal(stored[39], inheritProperties.PrimaryBillboard);
  assert.equal(stored[41], inheritProperties.PrimaryAttackFx);

  source[22][0] = -1;
  inheritProperties.SetProperties(null);
  assert.equal(stored[22][0], 22);
});

test("EveSpaceObject2 propagates Carbon inherit properties to existing and future owners", () =>
{
  const object = new EveSpaceObject2();
  const existingChildCalls = [];
  const existingLightCalls = [];
  const ordinaryChildCalls = [];
  Array.prototype.push.call(object.effectChildren, new (class extends IEveInheritPropertiesOwner
  {
    SetInheritProperties(properties)
    {
      existingChildCalls.push(properties);
    }
  })());
  Array.prototype.push.call(object.lights, new (class extends IEveInheritPropertiesOwner
  {
    SetInheritProperties(properties)
    {
      existingLightCalls.push(properties);
    }
  })());
  object.children.push({
    SetInheritProperties(properties)
    {
      ordinaryChildCalls.push(properties);
    }
  });

  const source = Array.from({ length: 44 }, (_value, index) => [index, 1, 2, 3]);
  object.SetInheritProperties(source);
  assert.equal(object.inheritProperties instanceof EveChildInheritProperties, true);
  const storage = object.inheritProperties;
  const stored = storage.GetProperties();
  assert.deepEqual(existingChildCalls, [stored]);
  assert.deepEqual(existingLightCalls, [stored]);
  assert.deepEqual(ordinaryChildCalls, []);

  let childWasInserted = null;
  const futureChildCalls = [];
  const futureChild = Object.assign(new (WithInterfaces(EveChildContainer, IEveInheritPropertiesOwner))(), {
    SetInheritProperties(properties)
    {
      childWasInserted = object.effectChildren.includes(futureChild);
      futureChildCalls.push(properties);
    }
  });
  object.AddToEffectChildrenList(futureChild);
  // Carbon notifies AFTER insertion - IList.h:43 says so in as many words -
  // so the child is already in the list when it is told.
  assert.equal(childWasInserted, true);
  assert.equal(object.effectChildren.at(-1), futureChild);
  // Carbon sets them before the Append (EveSpaceObject2.cpp:3403-3414) and again in the list's INSERTED arm
  // (cpp:386-396), so the child is told twice.
  assert.deepEqual(futureChildCalls, [stored, stored]);

  let lightWasInserted = null;
  const futureLightCalls = [];
  const futureLight = Object.assign(new (WithInterfaces(Tr2Light, IEveInheritPropertiesOwner))(), {
    SetInheritProperties(properties)
    {
      lightWasInserted = object.lights.includes(futureLight);
      futureLightCalls.push(properties);
    }
  });
  object.AddLight(futureLight);
  assert.equal(lightWasInserted, true, "the light is in the list before it is told");
  assert.equal(object.lights.at(-1), futureLight);
  assert.deepEqual(futureLightCalls, [stored]);

  const replacement = Array.from({ length: 44 }, (_value, index) => [43 - index, 4, 5, 6]);
  object.SetInheritProperties(replacement);
  assert.equal(object.inheritProperties, storage);
  assert.equal(object.inheritProperties.GetProperties(), stored);
  assert.deepEqual(Array.from(stored[0]), replacement[0]);
  assert.deepEqual(existingChildCalls, [stored, stored]);
  assert.deepEqual(existingLightCalls, [stored, stored]);
  assert.deepEqual(futureChildCalls, [stored, stored, stored]);
  assert.deepEqual(futureLightCalls, [stored, stored]);
  assert.deepEqual(ordinaryChildCalls, []);

  object.ClearLights();
  assert.deepEqual([ ...object.lights ], []);

  const nullObject = new EveSpaceObject2();
  const nullCalls = [];
  Array.prototype.push.call(nullObject.effectChildren, new (class extends IEveInheritPropertiesOwner
  {
    SetInheritProperties(properties)
    {
      nullCalls.push(properties);
    }
  })());
  nullObject.SetInheritProperties(null);
  const zeroStorage = nullObject.inheritProperties.GetProperties();
  assert.equal(zeroStorage.length, 44);
  assert.deepEqual(zeroStorage.map(color => Array.from(color)), Array.from({ length: 44 }, () => [0, 0, 0, 0]));
  assert.deepEqual(nullCalls, [zeroStorage]);
});

test("EveSpaceObject2 owns the Carbon controller graph and mesh alias", t =>
{
  const object = new EveSpaceObject2();
  const mesh = withMethods(t, new Tr2Mesh(), { GetGeometryResource: () => null });
  const calls = [];
  const controller = Object.assign(new Tr2Controller(), {
    linked: false,
    IsLinked()
    {
      return this.linked;
    },
    Link(owner)
    {
      this.linked = true;
      calls.push(["link", owner]);
    },
    SetVariable(name, value)
    {
      calls.push(["controller-variable", name, value]);
    },
    HandleEvent(name)
    {
      calls.push(["controller-event", name]);
    },
    Start()
    {
      calls.push(["controller-start"]);
    }
  });
  const child = Object.assign(new EveChildContainer(), {
    name: "child",
    SetVariable(name, value)
    {
      calls.push(["wrong-child-variable", name, value]);
    },
    SetControllerVariable(name, value)
    {
      calls.push(["child-variable", name, value]);
    },
    HandleControllerEvent(name)
    {
      calls.push(["child-event", name]);
    },
    StartControllers()
    {
      calls.push(["child-start"]);
    },
    SetProceduralContainerVariable(name, value)
    {
      calls.push(["procedural", name, value]);
    }
  });
  const overlay = {
    SetControllerVariable(name, value)
    {
      calls.push(["overlay-variable", name, value]);
    },
    HandleControllerEvent(name)
    {
      calls.push(["overlay-event", name]);
    },
    StartControllers()
    {
      calls.push(["overlay-start"]);
    }
  };

  assert.equal(BeClasses.DynamicCast(object, EveEntity), object);
  assert.equal(getRegisteredConstructor("EveSpaceObject2"), EveSpaceObject2);
  object.SetMesh(mesh);
  assert.equal(object.GetMesh(), mesh);
  // "meshLod" is m_mesh's second Blue name, reached through the schema.
  const meshLod = memberRows(EveSpaceObject2).find(member => member.name === "meshLod");
  assert.equal(meshLod.key, "mesh");
  assert.equal(((meshLod.editFlags & EDITFLAGS.PERSIST) !== 0), true);
  assert.equal(new EveSpaceObject2().mesh, null);
  object.SetValues({ mesh: null });
  assert.equal(object.mesh, null);

  assert.deepEqual(object.GetControllerVariables(), {
    DirtLevel: 0,
    ActivationStrength: 1,
    ShieldDamage: 1,
    ArmorDamage: 1,
    HullDamage: 1,
    ClipSphereFactor: 0,
    ClipSphereFactor2: 0
  });

  object.AddController(controller);
  assert.equal(calls[0][0], "link");
  assert.equal(calls[0][1], object);
  assert.deepEqual(calls.slice(1).map(call => call.slice(1)), [
    ["DirtLevel", 0],
    ["ActivationStrength", 1],
    ["ShieldDamage", 1],
    ["ArmorDamage", 1],
    ["HullDamage", 1],
    ["ClipSphereFactor", 0],
    ["ClipSphereFactor2", 0]
  ]);
  const afterAdd = calls.slice();
  object.Initialize();
  assert.deepEqual(calls, afterAdd);

  calls.length = 0;
  object.AddToEffectChildrenList(child);
  assert.equal(calls.some(call => call[0] === "wrong-child-variable"), false);
  Array.prototype.push.call(object.overlayEffects, overlay);
  assert.equal(object.GetEffectChildByName("child"), child);
  calls.length = 0;
  object.SetControllerVariable("DirtLevel", 0.75);
  object.HandleControllerEvent("activate");
  object.StartControllers();
  object.SetProceduralContainerVariable("seed", 42);
  assert.deepEqual(calls, [
    ["controller-variable", "DirtLevel", 0.75],
    ["child-variable", "DirtLevel", 0.75],
    ["overlay-variable", "DirtLevel", 0.75],
    ["controller-event", "activate"],
    ["child-event", "activate"],
    ["overlay-event", "activate"],
    ["controller-start"],
    ["child-start"],
    ["overlay-start"],
    ["procedural", "seed", 42]
  ]);
  object.RemoveFromEffectChildrenList(child);
  assert.equal(object.GetEffectChildByName("child"), null);
  const remaining = [ ...object.effectChildren ];
  object.RemoveFromEffectChildrenList(child);
  assert.deepEqual([ ...object.effectChildren ], remaining, "removing an absent child leaves the list");
});

test("EveSpaceObject2 evaluates Carbon model curves into detached world transforms", () =>
{
  const object = new EveSpaceObject2();
  const halfSqrt = Math.SQRT1_2;
  const translationCurve = {
    Update__Ticks(time, out)
    {
      assert.equal(time, 5);
      out[0] = 10;
      out[1] = 20;
      out[2] = 30;
    },
    GetValueAt__Ticks()
    {
      assert.fail("a void-returning Update must not fall through to GetValueAt");
    },
    GetValueDotAt__Ticks(time, out)
    {
      assert.equal(time, 5);
      out[0] = 1;
      out[1] = 2;
      out[2] = 3;
    }
  };
  const rotationCurve = {
    Update__Ticks(_time, out)
    {
      out[0] = 0;
      out[1] = 0;
      out[2] = 0;
      out[3] = 1;
    }
  };
  const modelRotationCurve = {
    Update__Ticks(_time, out)
    {
      out[0] = 0;
      out[1] = 0;
      out[2] = halfSqrt;
      out[3] = halfSqrt;
    }
  };
  const modelTranslationCurve = {
    Update__Ticks(_time, out)
    {
      out[0] = 1;
      out[1] = 0;
      out[2] = 0;
    }
  };

  object.translationCurve = translationCurve;
  object.rotationCurve = rotationCurve;
  object.SetModelRotationCurve(modelRotationCurve);
  object.SetModelTranslationCurve(modelTranslationCurve);
  object.modelScale = 2;
  assert.equal(object.GetModelRotationCurve(), modelRotationCurve);
  assert.equal(object.GetModelTranslationCurve(), modelTranslationCurve);
  assert.equal(object.UpdateWorldTransform(5), true);
  assert.equal(object.UpdateWorldTransform(5), false);
  assertVecNear(object.worldPosition, [10, 20, 30]);
  assertVecNear(object.worldVelocity, [1, 2, 3]);
  assertVecNear(object.worldTransform.slice(12, 15), [10, 22, 30]);

  const identity = mat4.multiply(mat4.create(), object.worldTransform, object.inverseWorldTransform);
  assertVecNear(identity, mat4.create(), 1e-5);
  assert.notEqual(object.GetLocalToWorldTransform(mat4.create()), object.inverseWorldTransform);
  const observer = mat4.create();
  assert.equal(object.GetObserverTransform(observer), observer, "written to the caller-owned out");
  assert.deepEqual(Array.from(observer), Array.from(object.worldTransform));
});

test("EveSpaceObject2 drives observers, controller frequency, mute, and emitter lookup", () =>
{
  const object = new EveSpaceObject2();
  const calls = [];
  class PlacementEmitter extends ITr2AudEmitter
  {
    UpdatePlacement(front, up, position)
    {
      calls.push(["placement", Array.from(front), Array.from(up), Array.from(position)]);
    }
    Mute()
    {
      calls.push(["mute"]);
    }
    Unmute()
    {
      calls.push(["unmute"]);
    }
  }
  // FindSoundEmitter's BlueCastPtr<ITr2AudEmitter> asks the class's interface table (EveSpaceObject2.cpp:4384).
  meta.define({ name: "EveSpaceObjectPlacementEmitter", interfaces: [ ITr2AudEmitter ] })(PlacementEmitter);
  const emitter = new PlacementEmitter();
  const observer = new TriObserverLocal();
  observer.name = "engine";
  observer.SetPosition([1, 2, 3]);
  observer.SetObserver(emitter);
  object.AddObserver(observer);
  object.translationCurve = { GetValueDotAt__Ticks(_time, out) { return out; },
    Update__Ticks(_time, out)
    {
      out[0] = 10;
      out[1] = 20;
      out[2] = 30;
    }
  };
  // A CONTROLLER FAKE HAS TO BE A CONTROLLER. This was a bare object literal
  // carrying Update alone, and the production code only tolerated it because
  // every call site read `controller?.SetVariable?.()`. The contract supplies
  // Carbon's empty bodies for the verbs this fake does not care about, which is
  // exactly what those hedges were emulating one call site at a time.
  class FrequencyController extends ITr2Controller
  {
    IsLinked()
    {
      return true;
    }

    Update(frequency)
    {
      calls.push(["frequency", frequency]);
    }
  }

  Array.prototype.push.call(object.controllers, new FrequencyController());
  object.estimatedPixelDiameter = 50;
  // The child records copies: the params are the pass's scratch, like Carbon's stack value valid only during the call.
  const childUpdates = [];
  Array.prototype.push.call(object.effectChildren, Object.assign(new EveSpaceObjectChild(), {
    IsAlwaysOn()
    {
      return false;
    },
    UpdateSyncronous(context, params)
    {
      childUpdates.push(["synchronous", context, { ...params }]);
    },
    UpdateAsyncronous(context, params)
    {
      childUpdates.push(["asynchronous", context, { ...params }]);
    }
  }));

  const synchronousContext = UpdateContext({ time: 4 });
  assert.equal(object.UpdateSyncronous(synchronousContext), true);
  assert.deepEqual(calls[0], ["placement", [0, 0, 1], [0, 1, 0], [11, 22, 33]]);
  assert.equal(childUpdates[0][0], "synchronous");
  assert.equal(childUpdates[0][1], synchronousContext);
  assert.equal(childUpdates[0][2].spaceObjectParent, object);
  assert.equal(childUpdates[0][2].activationStrength, 1);
  assert.equal(childUpdates[0][2].isVisible, true);
  assert.notEqual(childUpdates[0][2].localToWorldTransform, object.worldTransform);

  object.isVisible = true;
  const asynchronousContext = UpdateContext({ highDetailThreshold: 100 });
  assert.equal(object.UpdateAsyncronous(asynchronousContext), 0.5);
  object.isVisible = false;
  assert.equal(object.UpdateAsyncronous(asynchronousContext), 0);
  assert.deepEqual(calls.slice(1, 3), [["frequency", 0.5], ["frequency", 0]]);
  assert.equal(childUpdates[1][0], "asynchronous");
  assert.equal(childUpdates[1][1], asynchronousContext);
  assert.equal(childUpdates[1][2].controllerUpdateFrequency, 0.5);
  assert.equal(childUpdates[2][2].controllerUpdateFrequency, 0);
  assert.equal(object.FindSoundEmitter("engine"), emitter);

  // Carbon's SetMute ignores its argument and pushes the flag the object holds (CE-400).
  object.SetMute(true);
  assert.deepEqual(calls.slice(3), [], "the argument is ignored");
  object.mute = true;
  object.SetMute(false);
  object.mute = false;
  object.SetMute(true);
  assert.deepEqual(calls.slice(3), [["mute"], ["unmute"]]);

  const nestedEmitter = {};
  // Carbon casts each effect child to ITr2SoundEmitterOwner.
  Array.prototype.push.call(object.effectChildren, Object.assign(new ITr2SoundEmitterOwner(), {
    FindSoundEmitter(name)
    {
      return name === "nested" ? nestedEmitter : null;
    }
  }));
  assert.equal(object.FindSoundEmitter("nested"), nestedEmitter);

  object.observers.unshift({
    name: "silent",
    observer: emitter,
    GetObserver()
    {
      return null;
    }
  });
  assert.equal(object.FindSoundEmitter("silent"), null);
});

test("maintained EveSpaceObject2, inherit properties, and TriObserverLocal replace generated fallbacks", () =>
{
  const generatedSpaceObject = new URL("../../src/trinity/generated/eve/spaceObject/EveSpaceObject2.js", import.meta.url);
  const generatedInheritProperties = new URL("../../src/trinity/generated/eve/child/EveChildInheritProperties.js", import.meta.url);
  const generatedObserver = new URL("../../src/trinity/generated/trinityCore/TriObserverLocal.js", import.meta.url);
  assert.equal(existsSync(generatedSpaceObject), false);
  assert.equal(existsSync(generatedInheritProperties), false);
  assert.equal(existsSync(generatedObserver), false);

  const summary = JSON.parse(readFileSync(new URL("../../src/trinity/generated/summary.json", import.meta.url), "utf8"));
  const skipped = summary.skipped.filter(entry =>
    ["EveChildInheritProperties", "EveSpaceObject2", "TriObserverLocal"].includes(entry.className)
  );
  assert.deepEqual(skipped.map(entry => entry.className).sort(), [
    "EveChildInheritProperties",
    "EveSpaceObject2",
    "TriObserverLocal"
  ]);
  assert.equal(skipped.every(entry => entry.reason === "hand-maintained source exists"), true);
});

function makeLocatorSet(name, records)
{
  const set = new EveLocatorSets();
  set.SetName(name);
  set.Append(records);
  return set;
}

test("EveSpaceObject2 answers Carbon locator set queries in object and world space", () =>
{
  const object = new EveSpaceObject2();
  object.locatorSets.push(makeLocatorSet("damage", [
    { position: [1, 0, 0], direction: [0, 0, 0, 1], boneIndex: 0 },
    { position: [0, 0, 5], direction: [0.7071067811865476, 0, 0, 0.7071067811865476], boneIndex: 0 }
  ]));
  object.locatorSets.push(makeLocatorSet("attach", [
    { position: [0, 9, 0], direction: [0, 0, 0, 1], boneIndex: 0 }
  ]));

  assert.equal(object.GetDamageLocatorCount(), 2);
  assert.equal(object.GetLocatorCount("damage"), 2);
  assert.equal(object.GetLocatorCount("attach"), 1);
  assert.equal(object.GetLocatorCount("missing"), 0);

  assertVecNear(object.GetDamageLocator(0, vec3.create()), [1, 0, 0]);
  assertVecNear(object.GetDamageLocator(1, vec3.create()), [0, 0, 5]);
  assertVecNear(object.GetDamageLocator(7, vec3.create()), [0, 0, 0]);
  // Direction is +Y rotated by the authored quaternion: identity keeps +Y,
  // the second rotates +Y onto +Z (90 degrees around +X).
  assertVecNear(object.GetDamageLocatorDirectionLocal(0, vec3.create()), [0, 1, 0]);
  assertVecNear(object.GetDamageLocatorDirectionLocal(1, vec3.create()), [0, 0, 1]);
  assertVecNear(object.GetDamageLocatorDirectionLocal(-1, vec3.create()), [0, 0, 0]);

  mat4.fromTranslation(object.worldTransform, [10, 20, 30]);
  mat4.invert(object.inverseWorldTransform, object.worldTransform);
  assertVecNear(object.GetTransformedDamageLocator(0, vec3.create()), [11, 20, 30]);
  // Out-of-range indices return (0,0,0) untransformed, as Carbon does.
  assertVecNear(object.GetTransformedDamageLocator(9, vec3.create()), [0, 0, 0]);

  assertVecNear(object.GetLocatorPositionFromSet(1, false, "damage"), [0, 0, 5]);
  assertVecNear(object.GetLocatorPositionFromSet(1, true, "damage"), [10, 20, 35]);
  assertVecNear(object.GetLocatorPositionFromSet(-1, true, "damage"), [10, 20, 30]);
  assertVecNear(object.GetLocatorPositionFromSet(9, false, "damage"), [0, 0, 0]);
  assertVecNear(object.GetLocatorRotationFromSet(0, false, "damage"), [0, 1, 0]);
  assertVecNear(object.GetLocatorRotationFromSet(1, false, "damage"), [0, 0, 1]);
  assertVecNear(object.GetLocatorRotationFromSet(-1, true, "damage"), [0, 1, 0]);
  // The FromSet wrappers go through Carbon's bool GetLocatorPosition / GetLocatorDirection (cpp:2804-2846, 2960-2989).
  const locatorOut = new Float32Array(3);
  assert.equal(object.GetLocatorPosition(locatorOut, 1, true, "damage"), true);
  assertVecNear(locatorOut, [10, 20, 35]);
  assert.equal(object.GetLocatorPosition(locatorOut, 9, true, "damage"), false, "missing locator");
  // A missing locator writes the world translation.
  assertVecNear(locatorOut, [10, 20, 30]);
  assert.equal(object.GetLocatorDirection(locatorOut, 1, false, "damage"), true);
  assertVecNear(locatorOut, [0, 0, 1]);
  assert.equal(object.GetLocatorDirection(locatorOut, -1, false, "damage"), false);
  assertVecNear(locatorOut, [0, 1, 0]);

  // Close locator ignores facing; index 1 sits nearest the queried point.
  assert.equal(object.GetCloseLocatorIndex([10, 20, 34], "damage"), 1);
  assert.equal(object.GetCloseLocatorIndex([11.5, 20, 30], "damage"), 0);
  assert.equal(object.GetCloseLocatorIndex([0, 0, 0], "missing"), -1);
  // The script surface maps GetGoodLocatorIndex onto the same query.
  assert.equal(object.GetGoodLocatorIndex([10, 20, 34], "damage"), 1);
});

test("EveSpaceObject2 locator transforms resolve by name with animated-bone priority", () =>
{
  const object = new EveSpaceObject2();
  const locator = new EveLocator2();
  locator.SetName("locator_attach_a01");
  mat4.fromTranslation(locator.transform, [4, 5, 6]);
  object.locators.push(locator);

  const transform = object.GetEveLocatorTransform("locator_attach_a01");
  assertVecNear(Array.from(transform).slice(12, 15), [4, 5, 6]);
  // Unknown names answer with the identity, as Carbon does.
  assertVecNear(Array.from(object.GetEveLocatorTransform("missing")), Array.from(mat4.create()));
  // An animation updater that resolves the name wins over the authored
  // transform; one that does not falls back to it.
  object.animationUpdater = {
    GetBoneWorldTransform(name, out)
    {
      if (name !== "locator_attach_a01") return false;
      mat4.fromTranslation(out, [7, 8, 9]);
      return true;
    }
  };
  assertVecNear(Array.from(object.GetEveLocatorTransform("locator_attach_a01")).slice(12, 15), [7, 8, 9]);
  object.animationUpdater = {
    GetBoneWorldTransform()
    {
      return false;
    }
  };
  assertVecNear(Array.from(object.GetEveLocatorTransform("locator_attach_a01")).slice(12, 15), [4, 5, 6]);
});

// The same CPU resource shape exercised in granny-animation.test.js, with mesh
// bindings deliberately reversed from skeleton order. This is an authored API
// fixture, not a claim that a real turret mounting asset has been qualified.
function createLocatorAnimationFixture(t)
{
  const orientation = [0, 0, Math.SQRT1_2, Math.SQRT1_2];
  const scaleShear = [2, 0, 0, 0, 3, 0, 0, 0, 4];
  const identityRotation = [0, 0, 0, 1];
  const identityScale = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const curve = (knots, controls, dimension, degree = 1) => ({ knots, controls, dimension, degree });
  const animation = new Tr2GrannyAnimation();
  animation.model_ = "LocatorShip";
  assert.equal(animation.SetGrannyResource({
    models: [{
      name: "LocatorShip",
      skeleton: { bones: [
        { name: "joint_only", parentIndex: -1, position: [0, 0, 0], orientation, scaleShear },
        { name: "shared", parentIndex: 0, position: [0, 2, 0], orientation: identityRotation, scaleShear: identityScale }
      ] },
      meshBindings: [0]
    }],
    meshes: [{ boneBindings: [{ name: "shared" }, { name: "joint_only" }] }],
    animations: [{
      name: "Move",
      duration: 2,
      trackGroups: [{
        name: "LocatorShip",
        transformTracks: [{
          name: "joint_only",
          position: curve([0, 2], [0, 0, 0, 10, 0, 0], 3),
          orientation: curve([0], orientation, 4, 0),
          scaleShear: curve([0], scaleShear, 9, 0)
        }, {
          name: "shared",
          position: curve([0, 2], [0, 2, 0, 0, 4, 0], 3),
          orientation: curve([0], identityRotation, 4, 0),
          scaleShear: curve([0], identityScale, 9, 0)
        }]
      }]
    }]
  }), true);
  t.after(() => animation.ClearAnimations());

  const object = new EveSpaceObject2();
  object.animationUpdater = animation;
  for (const name of ["shared", "static_only"])
  {
    const locator = new EveLocator2();
    locator.SetName(name);
    locator.transform.set([0, 2, 0, 0, -3, 0, 0, 0, 0.5, 0, 4, 0, 13, 17, 19, 1]);
    object.locators.push(locator);
  }
  return { object, animation };
}

test("EveSpaceObject2 publishes its qualified native locator enum", () =>
{
  const values = EveSpaceObject2.LocatorType;
  assert.deepEqual(values, { ELT_TRANSFORM: 0, ELT_JOINT: 1, ELT_COUNT: 2 });
  assert.equal(Object.isFrozen(values), true);
  assert.equal(blue.enums.GetEnum("trinity.EveSpaceObject2.LocatorType"), values);
  const info = blue.enums.GetEnumInfo("trinity.EveSpaceObject2.LocatorType");
  assert.equal(Object.hasOwn(info, "source"), false, "the header is cited in source, not registered");
  assert.equal(info.exposedName, undefined, "the native header enum has no invented Blue module alias");
  assert.equal(blue.enums.HasEnum("EveSpaceObject2.LocatorType"), false);
  assert.equal(blue.enums.HasEnum("LocatorType"), false);
});

test("EveSpaceObject2 counts authored locator prefixes and preserves exact first-match lookup", t =>
{
  const { object } = createLocatorAnimationFixture(t);
  object.locators.length = 0;
  for (const name of ["mount_a", "mount_b", "Mount_a", "other_mount", "mount_a"])
  {
    const locator = new EveLocator2();
    locator.SetName(name);
    object.locators.push(locator);
  }
  for (const prefix of [undefined, null, ""]) assert.equal(object.CountLocatorsByPrefix(prefix), 5);
  assert.equal(object.CountLocatorsByPrefix("mount_"), 3);
  assert.equal(object.CountLocatorsByPrefix("mount_a"), 2);
  assert.equal(object.CountLocatorsByPrefix("Mount_"), 1);
  assert.equal(object.CountLocatorsByPrefix("_mount"), 0);
  assert.equal(object.CountLocatorsByPrefix("joint_only"), 0, "skeleton names are not authored locators");
  const indexOut = { index: 99 };
  assert.equal(object.FindLocatorTransformByName("mount_a", indexOut), true);
  assert.equal(indexOut.index, 0, "EveSpaceObject2.cpp:1379-1392 returns the first exact match");
  assert.equal(object.FindLocatorTransformByName("MOUNT_A", indexOut), false);
  assert.equal(indexOut.index, 0, "failed lookup must not clear the caller's previous index");
});

test("EveSpaceObject2 determines locator types with joint priority and unchanged miss holders", t =>
{
  const { object, animation } = createLocatorAnimationFixture(t);
  const { ELT_TRANSFORM, ELT_JOINT, ELT_COUNT } = EveSpaceObject2.LocatorType;
  assert.deepEqual(animation.GetAnimationBoneList(), ["joint_only", "shared"]);
  const indexOut = { index: 99 };
  assert.equal(object.FindLocatorTransformByName("shared", indexOut), true);
  assert.equal(indexOut.index, 0);
  assert.equal(object.FindLocatorJointByName("shared", indexOut), true);
  assert.equal(indexOut.index, 1, "skeleton index, despite shared being mesh binding zero");
  assert.equal(object.DetermineLocatorType("shared", indexOut), ELT_JOINT);
  assert.equal(indexOut.index, 1, "EveSpaceObject2.cpp:1362 gives the joint priority over the authored locator");
  assert.equal(object.DetermineLocatorType("joint_only", indexOut), ELT_JOINT);
  assert.equal(indexOut.index, 0, "joint index zero remains valid without an authored locator");
  assert.equal(object.DetermineLocatorType("static_only", indexOut), ELT_TRANSFORM);
  assert.equal(indexOut.index, 1);
  for (const name of ["missing", "Shared", "JOINT_ONLY"])
  {
    indexOut.index = 57;
    assert.equal(object.FindLocatorTransformByName(name, indexOut), false);
    assert.equal(indexOut.index, 57);
    assert.equal(object.FindLocatorJointByName(name, indexOut), false);
    assert.equal(indexOut.index, 57);
    assert.equal(object.DetermineLocatorType(name, indexOut), ELT_COUNT);
    assert.equal(indexOut.index, 57);
  }
  object.animationUpdater = null;
  assert.equal(object.FindLocatorJointByName("joint_only", indexOut), false);
  assert.equal(indexOut.index, 57);
  assert.equal(object.DetermineLocatorType("shared", indexOut), ELT_TRANSFORM);
  assert.equal(indexOut.index, 0);
});

test("PushRenderables counts a drawn hull as high or low detail (EveSpaceObject2.cpp:1535-1542)", () =>
{
  const high = blue.statistics.Find("Trinity/EveSpaceObject2/highDetailObjects");
  const low = blue.statistics.Find("Trinity/EveSpaceObject2/lowDetailObjects");
  const object = new EveSpaceObject2();
  object.mesh = new Tr2Mesh();
  object._isMeshVisible = true;
  const read = () => { CcpStatistics.Update(); return [ high.GetValue(), low.GetValue() ]; };
  read();

  for (const [ lod, counts ] of [ [ Tr2Lod.TR2_LOD_HIGH, [ 1, 0 ] ], [ Tr2Lod.TR2_LOD_MEDIUM, [ 1, 0 ] ], [ Tr2Lod.TR2_LOD_LOW, [ 0, 1 ] ] ])
  {
    object.lodLevel = lod;
    object.PushRenderables([]);
    assert.deepEqual(read(), counts);
  }

  object._isMeshVisible = false;
  object.PushRenderables([]);
  assert.deepEqual(read(), [ 0, 0 ], "a hidden hull is not counted");
});

test("GetPerObjectData uploads no bones without an animation updater", () =>
{
  // Carbon: EveSpaceObject2::GetPerObjectData (EveSpaceObject2.cpp:1420) tests the pointer before IsInitialized.
  const object = new EveSpaceObject2();
  object.animationUpdater = null;
  const data = object.GetPerObjectData();
  assert.equal(data.vs.Get("boneOffsets")[2], 0);
  assert.equal(data.ps, object._psData);
});

test("EveSpaceObject2 typed locator transforms use current skeleton world matrices and copy outputs", t =>
{
  const { object, animation } = createLocatorAnimationFixture(t);
  const { ELT_TRANSFORM, ELT_JOINT } = EveSpaceObject2.LocatorType;
  const authored = Array.from(object.locators[0].GetTransform());
  const out = mat4.create();
  assert.equal(object.GetLocatorTransform(ELT_TRANSFORM, 0, out), out);
  assertVecNear(out, authored);
  const detached = object.GetLocatorTransform(ELT_TRANSFORM, 0);
  assert.notEqual(detached, object.locators[0].GetTransform());
  detached[12] = 999;
  assertVecNear(object.locators[0].GetTransform(), authored);

  assert.equal(animation.PlayAnimation("Move", true, 0, 0, 1, false), true);
  animation.Update(0);
  const expectedWorld = x => [0, 2, 0, 0, -3, 0, 0, 0, 0, 0, 4, 0, x, 0, 0, 1];
  assertVecNear(object.GetLocatorTransform(ELT_JOINT, 1), expectedWorld(-6), 1e-5);
  animation.Update(1);
  assert.equal(object.GetLocatorTransform(ELT_JOINT, 1, out), out);
  assertVecNear(out, expectedWorld(-4), 1e-5);
  assertVecNear(object.GetLocatorTransform(ELT_JOINT, 0), expectedWorld(5), 1e-5);
  assert.equal(animation.GetMeshBoneCount(), 2);
  const palette = animation.GetMeshBoneMatrixList();
  assert.ok(Math.abs(palette[3] - 2) < 1e-5, "mesh binding zero is the shared joint's bind-relative matrix");
  assert.ok(Math.abs(palette[15] - 5) < 1e-5, "mesh binding one is the root, not skeleton joint one");

  assert.equal(object.GetEveLocatorTransform("shared", out), out);
  assertVecNear(out, expectedWorld(-4), 1e-5);
  assertVecNear(object.GetEveLocatorTransform("static_only"), authored);
  // GetEveLocatorTransform requires an authored locator even when a bone exists.
  assertVecNear(object.GetEveLocatorTransform("joint_only"), mat4.create());
  assertVecNear(object.GetEveLocatorTransform("missing"), mat4.create());
  out[12] = 777;
  assertVecNear(object.GetLocatorTransform(ELT_JOINT, 1), expectedWorld(-4), 1e-5);
});

test("EveSpaceObject2 typed locator misses leave output matrices untouched", t =>
{
  const { object } = createLocatorAnimationFixture(t);
  const { ELT_TRANSFORM, ELT_JOINT, ELT_COUNT } = EveSpaceObject2.LocatorType;
  const out = mat4.create();
  out.set([2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53]);
  const unchanged = Array.from(out);
  for (const type of [ELT_TRANSFORM, ELT_JOINT])
  {
    for (const index of [-1, 0.5, 2, 1000, NaN, Infinity, "0", null, undefined])
    {
      assert.equal(object.GetLocatorTransform(type, index, out), null, `${type}/${String(index)}`);
      assert.deepEqual(Array.from(out), unchanged);
    }
  }
  for (const type of [ELT_COUNT, -1, 0.5, NaN, Infinity])
  {
    assert.equal(object.GetLocatorTransform(type, 0, out), null);
    assert.deepEqual(Array.from(out), unchanged);
  }
  object.animationUpdater = null;
  assert.equal(object.GetLocatorTransform(ELT_JOINT, 0, out), null);
  assert.deepEqual(Array.from(out), unchanged);
  object.animationUpdater = new Tr2GrannyAnimation();
  assert.equal(object.GetLocatorTransform(ELT_JOINT, 0, out), null);
  assert.deepEqual(Array.from(out), unchanged);
});

test("EveSpaceObject2 bounds follow Carbon dynamic-sphere and cached-box rules", () =>
{
  const object = new EveSpaceObject2();
  object.modelScale = 2;
  object.boundingSphereCenter.set([1, 2, 3]);
  object.boundingSphereRadius = 5;
  assertVecNear(object.GetBoundingSphereCenter(vec3.create()), [1, 2, 3]);
  assert.equal(object.GetBoundingSphereRadius(), 10);

  // Without a mesh the local box answers from the (initially empty) cache.
  const empty = object.GetLocalBoundingBox();
  assertVecNear(empty.min, [0, 0, 0]);
  assertVecNear(empty.max, [0, 0, 0]);

  object.mesh = {
    GetBoundingBox(min, max)
    {
      min.set([-1, -2, -3]);
      max.set([4, 5, 6]);
      return true;
    }
  };
  const minBounds = new Float32Array(3);
  const maxBounds = new Float32Array(3);
  assert.equal(object.GetLocalBoundingBox(minBounds, maxBounds), true);
  assertVecNear(minBounds, [-1, -2, -3]);
  assertVecNear(maxBounds, [4, 5, 6]);
  // The cached copy answers again once the mesh disappears (lags one frame).
  object.mesh = null;
  const cached = object.GetLocalBoundingBox();
  assertVecNear(cached.min, [-1, -2, -3]);
  assertVecNear(cached.max, [4, 5, 6]);

  // Skinned bounds report disabled markers until dynamic bounds are enabled.
  assertVecNear(object.CalculateSkinnedBoundingSphere(vec4.create()), [0, 0, 0, -1]);
  const box = object.CalculateSkinnedBoundingBoxFromTransform(mat4.create());
  // BoundingBoxInitialize's FLT_MAX and -FLT_MAX (Utilities/BoundingBox.cpp:118-127).
  assert.equal(box.min[0], 3.4028234663852886e38);
  assert.equal(box.max[0], -3.4028234663852886e38);

  const geometry = {
    IsUsingCMF()
    {
      return true;
    }
  };
  // The box path reads Carbon's m_geometryResFromMesh, the resource PrepareForAnimation borrowed from the mesh.
  object._geometryResFromMesh = geometry;
  object.mesh = {
    GetGeometryResource()
    {
      return geometry;
    },
    GetBoundingBox(min, max)
    {
      min.set([-1, -1, -1]);
      max.set([1, 1, 1]);
      return true;
    }
  };
  object.dynamicBoundingSphereEnabled = true;
  assertVecNear(object.CalculateSkinnedBoundingSphere(vec4.create()), [1, 2, 3, 10]);
  const shifted = object.CalculateSkinnedBoundingBoxFromTransform(mat4.fromTranslation(mat4.create(), [10, 0, 0]));
  assertVecNear(shifted.min, [9, -1, -1]);
  assertVecNear(shifted.max, [11, 1, 1]);
});

test("EveSpaceObject2 restores Carbon world bounds, visibility, renderables, and mesh LOD", () =>
{
  const object = new EveSpaceObject2();
  const calls = [];
  const geometryResource = {
    IsGood()
    {
      return true;
    },
    GetLodIndexForScreenSize(meshIndex, screenSize)
    {
      calls.push(["lod", meshIndex, screenSize]);
      return 2;
    }
  };
  object.mesh = {
    GetMeshIndex()
    {
      return 3;
    },
    GetGeometryResource()
    {
      return geometryResource;
    },
    GetBoundingBox(min, max)
    {
      min.set([-1, -2, -3]);
      max.set([1, 2, 3]);
      return true;
    },
    IsLoading()
    {
      return false;
    },
    UseWithScreenSize(size, radius)
    {
      calls.push(["screen", size, radius]);
    }
  };
  object.modelScale = 2;
  object.translationCurve = { GetValueDotAt__Ticks(_time, out) { return out; },
    Update__Ticks(_time, out)
    {
      out.set([10, 0, 0]);
    }
  };
  object.SetBoundingSphereInformation(new Float32Array([1, 2, 3, 5]));
  object.UpdateWorldTransform(1);
  // Carbon refreshes the world sphere from PrepareShaderData and nowhere else,
  // so a test reading bounds has to ask for it.
  object.UpdateWorldBounds();

  const sphere = new Float32Array(4);
  assert.equal(object.GetBoundingSphere(sphere), true);
  assertVecNear(sphere, [12, 4, 6, 10]);
  assertVecNear(object.modelWorldPosition, [12, 4, 6]);
  assert.equal(object.IsBoundingBoxReady(), true);

  object.GetLocalBoundingBox();
  const worldBounds = object.GetWorldBoundingBox();
  assertVecNear(worldBounds.min, [8, -4, -6]);
  assertVecNear(worldBounds.max, [12, 4, 6]);

  const child = {
    GetBoundingSphere(out)
    {
      out.set([20, 0, 0, 2]);
      return true;
    },
    UpdateVisibility()
    {
      calls.push(["child-visibility"]);
    },
    GetRenderables(out)
    {
      out.push("child");
    }
  };
  object.children.push(child);
  assert.equal(object.GetBoundingSphere(sphere, 1), true);
  assert.ok(sphere[3] > 10);

  const frustum = FixedFrustum();
  assert.equal(object.EstimatePixelDiameter(frustum), 80);
  assert.equal(object.UpdateVisibility(UpdateContext({
    frustum,
    visibilityThreshold: 1,
    lowDetailThreshold: 20,
    mediumDetailThreshold: 60,
    lodFactor: 0.5
  })), true);
  assert.equal(object.IsInFrustum(), true);
  assert.equal(object.lodLevel, Tr2Lod.TR2_LOD_HIGH);
  assert.deepEqual(object.GetRenderables__Impostors([], null), [object, "child"]);
  assert.deepEqual(calls.find(call => call[0] === "screen"), ["screen", 150, 10]);
  assert.equal(object.GetLastUsedMeshLod(), 2);
  assert.deepEqual(calls.find(call => call[0] === "lod"), ["lod", 3, 150]);

  // CE-02: Carbon c8ff474c uses the reciprocal for mesh selection. A larger
  // factor reduces the pixel size delivered to geometry, rather than increasing it.
  calls.length = 0;
  object.UpdateVisibility(UpdateContext({ frustum, lodFactor: 2 }));
  assert.deepEqual(calls.find(call => call[0] === "screen"), ["screen", 37.5, 10]);
  assert.equal(object.GetLastUsedMeshLod(), 2);
  assert.deepEqual(calls.find(call => call[0] === "lod"), ["lod", 3, 37.5]);

  object.FreezeHighDetailMesh();
  assert.equal(object.GetLastUsedMeshLod(), 0);
});

test("EveSpaceObject2 rebuilds the authored bounding sphere from ready geometry", () =>
{
  const object = new EveSpaceObject2();
  assert.equal(object.RebuildBoundingSphereInformation(), false);
  const calls = [];
  object.mesh = {
    GetMeshIndex()
    {
      return 2;
    },
    GetGeometryResource()
    {
      return {
        IsGood()
        {
          return true;
        },
        RecalculateBoundingSphere()
        {
          calls.push("recalculate");
        },
        GetBoundingSphere(meshIndex, out)
        {
          calls.push(`sphere:${meshIndex}`);
          out.set([7, 8, 9, 11]);
        }
      };
    }
  };
  assert.equal(object.RebuildBoundingSphereInformation(), true);
  assert.deepEqual(calls, ["recalculate", "sphere:2"]);
  assertVecNear(object.boundingSphereCenter, [7, 8, 9]);
  assert.equal(object.boundingSphereRadius, 11);
});

test("EveSpaceObject2 delegates animation playback with Carbon wrapper constants", () =>
{
  const object = new EveSpaceObject2();
  // An updater with no file bound: every playback call queues or is a no-op.
  object.PlayAnimationOnce("gate");
  object.EndAnimation();
  object.ClearAnimations();

  const calls = [];
  object.animationUpdater = {
    PlayAnimation(...args)
    {
      calls.push(["play", ...args]);
    },
    EndAnimation()
    {
      calls.push(["end"]);
    },
    ClearAnimations()
    {
      calls.push(["clear"]);
    }
  };
  object.PlayAnimationOnce("open");
  object.PlayAnimationEx("spool", 3, 0.5, 2);
  object.PlayAnimationEx("spool", 3, 0.5, 2, false);
  object.ChainAnimation("close");
  object.ChainAnimationEx("wind", 2, 0.25, 0.5);
  object.EndAnimation();
  object.ClearAnimations();
  assert.deepEqual(calls, [
    ["play", "open", true, 1, 0, 1, true],
    ["play", "spool", true, 3, 0.5, 2, true],
    ["play", "spool", true, 3, 0.5, 2, false],
    ["play", "close", false, 1, 0, 1, true],
    ["play", "wind", false, 2, 0.25, 0.5, true],
    ["end"],
    ["clear"]
  ]);
});

test("EveSpaceObject2 routes impact effects through the impact overlay", () =>
{
  const object = new EveSpaceObject2();
  assert.equal(object.CreateImpact(0, [0, 0, 1], 2, 3), -1);
  object.ClearImpactDamage();
  object.SetImpactAnimation("boosters", true, 1);
  assert.equal(object.IsImpostor(), false);

  object.AddLocatorSet("damage", [
    { position: [0, 0, -5], direction: [1, 0, 0, 0], boneIndex: 0 },
    { position: [0, 0, 5], direction: [0.7071067811865476, 0, 0, 0.7071067811865476], boneIndex: 0 }
  ]);
  const calls = [];
  object.impactOverlay = Object.assign(new EveImpactOverlay(), {
    CreateImpact(...args)
    {
      calls.push(["impact", ...args]);
      return 42;
    },
    Clear()
    {
      calls.push(["clear"]);
    },
    ToggleEffect(name, on, duration)
    {
      calls.push(["toggle", name, on, duration]);
    }
  });
  assert.equal(object.CreateImpact(1, [0, 0, 1], 2, 3), 42);
  // The position sits in front of locator 1 (which faces +Z); the facing
  // gate picks it.
  assert.equal(object.CreateImpactFromPosition([0, 0, 8], [0, 0, -1], 2, 3), 42);
  object.ClearImpactDamage();
  object.SetImpactAnimation("hardener", false, 0.5);
  assert.deepEqual(calls, [
    ["impact", 1, [0, 0, 1], 2, 3, 1, -1, object],
    ["impact", 1, [0, 0, -1], 2, 3, 1, -1, object],
    ["clear"],
    ["toggle", "hardener", false, 0.5]
  ]);
});

test("GetGoodDamageLocatorIndex scores equidistant facing locators by direction, CE-423 fixed", () =>
{
  // Both locators face +Y and sit 10 from the target, so maxDistance - minDistance is 0. Carbon's distance fit is
  // then 0/0 = NaN (EveSpaceObject2.cpp:2671-2686) and it returns the closest locator, the first of the tie; ours
  // scores the equal distance as a full fit, so locator 1, whose direction fit is 1 against locator 0's 0, wins.
  const object = new EveSpaceObject2();
  object.AddLocatorSet("damage", [
    { position: [0, 20, 0], direction: [0, 0, 0, 1], boneIndex: 0 },
    { position: [0, 0, 0], direction: [0, 0, 0, 1], boneIndex: 0 }
  ]);
  assert.equal(object.GetGoodDamageLocatorIndex([0, 10, 0]), 1);
});

test("EveSpaceObject2 transforms locator records and freezes high detail meshes", () =>
{
  const object = new EveSpaceObject2();
  // Carbon picks the form once, for the whole argument (EveSpaceObject2_Blue.cpp:68-144): a Locator structure
  // list, or a sequence of (position, rotation, boneIndex) tuples. Results are always tuples.
  const records = new EveLocatorSets();
  records.Set("authored", [ { position: [1, 0, 0], direction: [0, 0, 0, 1], boneIndex: 0 } ]);
  const fromList = object.TransformLocators(records.GetLocators());
  assert.equal(fromList.length, 1);
  assertVecNear(fromList[0][0], [1, 0, 0]);
  assertVecNear(fromList[0][1], [0, 0, 0, 1]);
  assert.equal(fromList[0][2], 0);
  const fromTuples = object.TransformLocators([ [[0, 2, 0], [0, 0, 0, 1], 5] ]);
  assert.equal(fromTuples.length, 1);
  assertVecNear(fromTuples[0][0], [0, 2, 0]);
  assert.equal(fromTuples[0][2], 5);
  // A plain array is the tuple form, so a locator record in it is not read as one.
  assert.throws(
    () => object.TransformLocators([ { position: [1, 0, 0], direction: [0, 0, 0, 1], boneIndex: 0 } ]),
    TypeError);

  // Model transform: translation adds, then rotation spins position and
  // pre-multiplies the record rotation (sampled at the time origin).
  object.modelTranslationCurve = {
    GetValueAt__Ticks(_time, out)
    {
      out.set([0, 0, 3]);
    }
  };
  object.modelRotationCurve = {
    GetValueAt__Ticks(_time, out)
    {
      // 90 degrees around +Y: +Z maps onto +X.
      out.set([0, 0.7071067811865476, 0, 0.7071067811865476]);
    }
  };
  const moved = object.TransformLocators(records.GetLocators());
  assertVecNear(moved[0][0], [3, 0, -1], 1e-6);
  assertVecNear(moved[0][1], [0, 0.7071067811865476, 0, 0.7071067811865476], 1e-6);

  const decalStates = [];
  Array.prototype.push.call(object.decals, {
    SetHighDetailDecalState(state)
    {
      decalStates.push(state);
    }
  });
  object.FreezeHighDetailMesh();
  assert.deepEqual(decalStates, [true]);
});

test("merged damage locators resolve against the owning child's skeleton, not the parent's", () =>
{
  // A modular part 5 units along +X whose second damage locator rides bone 1;
  // the bone palette moves bone 1 by +2 on Y (Float4x3: rows of [R|t]).
  const child = new EveChildMesh();
  child.translation = [ 5, 0, 0 ];
  child.ownedLocatorSets.push(makeLocatorSet("damage", [
    { position: [ 1, 0, 0 ], direction: [ 0, 0, 0, 1 ], boneIndex: 0 },
    { position: [ 1, 0, 0 ], direction: [ 0, 0, 0, 1 ], boneIndex: 1 }
  ]));
  child.animationUpdater = {
    IsInitialized: () => true,
    GetMeshBoneCount: () => 2,
    GetMeshBoneMatrixList: () => new Float32Array([
      1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0,
      1, 0, 0, 0, 0, 1, 0, 2, 0, 0, 1, 0
    ])
  };

  const object = new EveSpaceObject2();
  object.locatorSets.push(makeLocatorSet("damage", [
    { position: [ 9, 9, 9 ], direction: [ 0, 0, 0, 1 ], boneIndex: 0 }
  ]));
  object.effectChildren.push(child);

  assert.equal(object.GetDamageLocatorCount(), 3);
  // Bone 0 is assumed unanimated: the merged position is the bind pose
  // lifted by childToObject.
  assertVecNear(object.GetDamageLocator(1, vec3.create()), [ 6, 0, 0 ]);
  // Bone 1 poses in the CHILD's skeleton first, then lifts into object
  // space - the parent's own (absent) skeleton never applies.
  assertVecNear(object.GetDamageLocator(2, vec3.create()), [ 6, 2, 0 ]);
  assertVecNear(object.GetDamageLocatorDirectionLocal(2, vec3.create()), [ 0, 1, 0 ]);

  // The bind position ignores the child's animation entirely.
  const bind = new Float32Array(3);
  assert.equal(object.GetDamageLocatorBindPosition(2, bind), true);
  assertVecNear(bind, [ 6, 0, 0 ]);
  assert.equal(object.GetDamageLocatorBindPosition(9, bind), false);
  assertVecNear(bind, [ 0, 0, 0 ]);
});

// Carbon installs EveSpaceObject2 on six of its own lists (cpp:217-222) and the
// lists notify it (cpp:291-469). We had no OnListModified at all, so two
// behaviours were simply absent: the LightOwner component never followed the
// list edges, and decal priorities were never renumbered.

test("the LightOwner component follows the light list's edges", () =>
{
  const object = new EveSpaceObject2();
  const calls = [];
  const registry = {
    RegisterComponent(type, owner) { calls.push([ "register", type, owner ]); },
    UnRegisterComponent(type, owner) { calls.push([ "unregister", type, owner ]); }
  };
  object.GetComponentRegistry = () => registry;

  object.AddLight(new Tr2Light());
  assert.equal(calls.length, 1, "the first light did not register the component");
  assert.equal(calls[0][0], "register");
  assert.equal(calls[0][2], object);

  // Control: a second light is not a second registration.
  const second = new Tr2Light();
  object.AddLight(second);
  assert.equal(calls.length, 1, "a later light registered again");

  // Control: removing one of two is not the last one.
  object.RemoveLight?.(second);
  if (object.lights.length === 2) object.lights.pop();

  object.ClearLights();
  assert.equal(calls.at(-1)[0], "unregister", "clearing the lights left the component registered");
  assert.deepEqual([ ...object.lights ], []);
});

test("decal priority is its index, renumbered on every structural change", () =>
{
  const object = new EveSpaceObject2();
  const makeDecal = name => ({ name, priority: null, SetPriority(value) { this.priority = value; } });
  const first = makeDecal("first");
  const second = makeDecal("second");
  const third = makeDecal("third");

  object.decals.push(first, second, third);

  // An insert at the front renumbers everything from that position.
  object.OnListModified(BLUELISTEVENT.BELIST_INSERTED, 0, 0, first, object.decals);
  assert.deepEqual([ first.priority, second.priority, third.priority ], [ 0, 1, 2 ]);

  // A swap renumbers exactly the two positions (cpp:455-459).
  first.priority = null;
  third.priority = null;
  object.OnListModified(BLUELISTEVENT.BELIST_SWAPPED, 0, 2, null, object.decals);
  assert.deepEqual([ first.priority, third.priority ], [ 0, 2 ]);

  // A move renumbers the span between the two, inclusive (cpp:460-467).
  first.priority = null;
  second.priority = null;
  third.priority = null;
  object.OnListModified(BLUELISTEVENT.BELIST_MOVED, 2, 0, null, object.decals);
  assert.deepEqual([ first.priority, second.priority, third.priority ], [ 0, 1, 2 ]);

  // Negative control: a list this object does not own is not renumbered.
  first.priority = null;
  object.OnListModified(BLUELISTEVENT.BELIST_INSERTED, 0, 0, null, [ first ]);
  assert.equal(first.priority, null);
});


test("a mesh-less EveSpaceObject2 with an impact overlay renders its impacts (Carbon EveSpaceObject2.cpp:1127-1135, 1545-1548, 1715-1716)", () =>
{
  const object = new EveSpaceObject2();
  object.SetBoundingSphereInformation(new Float32Array([0, 0, 0, 10]));
  object.UpdateWorldTransform(1);
  object.UpdateWorldBounds();
  const calls = [];
  const impactOverlay = new EveImpactOverlay();
  impactOverlay.GetBatches = (...args) =>
  {
    calls.push(args);
    return true;
  };
  object.impactOverlay = impactOverlay;

  const frustum = FixedFrustum();
  assert.equal(object.UpdateVisibility(UpdateContext({
    frustum,
    visibilityThreshold: 1,
    lowDetailThreshold: 20,
    mediumDetailThreshold: 60,
    lodFactor: 2
  })), true);
  assert.deepEqual(object.GetRenderables__Impostors([], null), [object]);
  assert.equal(object.GetBatches({}, 0, null, 0), true);
  assert.equal(calls.length, 1);
  // The screen size is computed without a mesh, so impacts pick a real LOD.
  assert.equal(calls[0][3], 37.5);

  object.impactOverlay = null;
  assert.deepEqual(object.GetRenderables__Impostors([], null), []);
  assert.equal(object.GetBatches({}, 0, null, 0), false);
});

test("attachments follow a space object's registry through insert, remove and ClearAttachments", () =>
{
  const registry = new EveComponentRegistry();
  const object = new EveSpaceObject2();

  // INSERTED while the hull is not registered does not register (EveSpaceObject2.cpp:478-486).
  const early = new EveSpriteSet();
  object.AddAttachment(early);
  assert.equal(early.GetComponentRegistry(), null);
  assert.ok(!registry.registeredEntities.includes(early));
  object.ClearAttachments();

  object.Register(registry);

  // INSERTED while registered (cpp:478-486).
  const attachment = new EveSpriteSet();
  object.AddAttachment(attachment);
  assert.equal(attachment.GetComponentRegistry(), registry);
  assert.ok(registry.registeredEntities.includes(attachment));

  // REMOVED, which Carbon does not gate (cpp:487-492).
  object.attachments.Remove(0);
  assert.equal(attachment.GetComponentRegistry(), null);
  assert.ok(!registry.registeredEntities.includes(attachment));

  // UNLOADSTART while registered (cpp:493-504).
  const cleared = new EveSpriteSet();
  object.AddAttachment(cleared);
  assert.equal(cleared.GetComponentRegistry(), registry);
  object.ClearAttachments();
  assert.equal(cleared.GetComponentRegistry(), null);
  assert.ok(!registry.registeredEntities.includes(cleared));

  object.UnRegister(registry);
});

test("EveSpaceObject2.Initialize leaves the locator merge and damage count to the SOF build (EveSpaceObject2.cpp:257-284)", () =>
{
  const object = new EveSpaceObject2();
  object.locatorSets.push(makeLocatorSet("damage", [
    { position: [0, 0, -5], direction: [0, 0, 0, 1], boneIndex: 0 },
    { position: [0, 0, 5], direction: [0, 0, 0, 1], boneIndex: 0 }
  ]));
  object.impactOverlay = new EveImpactOverlay();
  // A graph read from its fields starts with the damage filter idle, as a Carbon .red load does.
  object._damageFilterState = 0;

  object.Initialize();

  // The SOF build merges the locator sets and sets the damage count (EveSOF.cpp:2668, :3057, :3394); Initialize does
  // neither.
  assert.equal(object._damageFilterState, 0, "Initialize leaves the damage filter idle");
  assert.equal(object.impactOverlay.GetDamageOverlay().damageLocatorCount, 0);
});
