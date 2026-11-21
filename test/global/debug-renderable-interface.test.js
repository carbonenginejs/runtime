import { CjsGraph } from "../../src/global/graph/CjsGraph.js";
import { IRoot as ExposureRoot } from "../../src/blue/exposure/IRoot.js";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { ITr2DebugRenderable, ITr2DebugRenderer2 } from "@carbonenginejs/runtime/interfaces";
import { CjsSchema, meta } from "@carbonenginejs/runtime/schema";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../src/blue/schema/types/index.js";
import { classRows } from "../support/classRows.js";
import { getRegisteredClassName } from "../../src/global/blueexposure/className.js";
import { getRegisteredConstructor } from "../../src/global/blueexposure/registry.js";
import { vec3 } from "@carbonenginejs/runtime/math/vec3";
import { vec4 } from "@carbonenginejs/runtime/math/vec4";
import { mat4 } from "@carbonenginejs/runtime/math/mat4";
import { ITr2DebugRenderable as DirectDebugRenderable } from "../../src/global/interfaces/ITr2DebugRenderable.js";
import { ITr2DebugRenderer2 as DirectDebugRenderer } from "../../src/global/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../src/global/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../src/global/interfaces/Tr2DebugObjectReference.js";
import { mappedInterfaces } from "../../src/blue/compose/interface.js";
import { MarkerTag } from "../support/markerTags.js";
const { memberRows, propertyRows } = classRows(ClassInfo, carbonTypeOfEntry);

/** Carbon-stamped legacy decorators; #schema no longer exports them. */

test("ITr2DebugRenderable has one registered identity and its two native abstract methods", () =>
{
  assert.equal(ITr2DebugRenderable, DirectDebugRenderable);
  assert.equal(getRegisteredClassName(ITr2DebugRenderable), "ITr2DebugRenderable");
  assert.equal(getRegisteredConstructor("ITr2DebugRenderable"), ITr2DebugRenderable);
  for (const method of ["GetDebugOptions", "RenderDebugInfo"])
  {
    assert.equal(MarkerTag("ITr2DebugRenderable", method), "abstract");
  }
  assert.deepEqual(memberRows(ITr2DebugRenderable), []);
  assert.deepEqual(propertyRows(ITr2DebugRenderable), []);
  assert.deepEqual(Object.getOwnPropertyNames(ITr2DebugRenderable.prototype), [
    "constructor", "GetDebugOptions", "RenderDebugInfo"
  ]);
  assert.equal(Object.getPrototypeOf(ITr2DebugRenderable.prototype), ExposureRoot.prototype);
  assert.deepEqual(Array.from(mappedInterfaces(ITr2DebugRenderable)), [ExposureRoot]);
});

test("ITr2DebugRenderable requires both concrete debug operations", () =>
{
  class MissingDebugRenderable extends ITr2DebugRenderable {}
  for (const renderable of [new ITr2DebugRenderable(), new MissingDebugRenderable()])
  {
    assert.throws(() => renderable.GetDebugOptions(new Set()), /ITr2DebugRenderable\.GetDebugOptions\(options\) must be implemented/u);
    assert.throws(() => renderable.RenderDebugInfo({}), /ITr2DebugRenderable\.RenderDebugInfo\(renderer\) must be implemented/u);
  }
});

test("debug composition preserves caller-owned option accumulation and renderer identity without implicit query mapping", () =>
{
  const calls = [];
  class DebugRenderable
  {
    GetDebugOptions(options)
    {
      calls.push(options);
      options.add("Show bounds");
    }

    RenderDebugInfo(renderer)
    {
      calls.push(renderer);
    }
  }
  const getDebugOptions = DebugRenderable.prototype.GetDebugOptions;
  const renderDebugInfo = DebugRenderable.prototype.RenderDebugInfo;
  CjsSchema.exposure.inherit(ITr2DebugRenderable)(DebugRenderable, { kind: "class" });
  CjsSchema.exposure.mapInterface(ITr2DebugRenderable)(DebugRenderable);
  meta.define(DebugRenderable, { name: "TestSharedDebugRenderableProvider" });

  const renderable = new DebugRenderable();
  assert.equal(DebugRenderable.prototype.GetDebugOptions, getDebugOptions);
  assert.equal(DebugRenderable.prototype.RenderDebugInfo, renderDebugInfo);
  assert.equal(CjsGraph.cast(renderable, ITr2DebugRenderable), renderable);
  assert.equal(CjsGraph.cast({ GetDebugOptions() {}, RenderDebugInfo() {} }, ITr2DebugRenderable), null);

  const options = new Set(["Other provider"]);
  const renderer = {};
  assert.equal(renderable.GetDebugOptions(options), undefined);
  assert.equal(renderable.GetDebugOptions(options), undefined);
  assert.deepEqual(options, new Set(["Other provider", "Show bounds"]));
  assert.equal(renderable.RenderDebugInfo(renderer), undefined);
  assert.equal(calls[0], options);
  assert.equal(calls[1], options);
  assert.equal(calls[2], renderer);

  assert.deepEqual(mappedInterfaces(DebugRenderable), new Set([ExposureRoot, DebugRenderable, ITr2DebugRenderable]));
  assert.equal("Initialize" in renderable, false);
  assert.equal("SetValues" in renderable, false);
});

test("the shared debug contract imports without Trinity, audio, model or device startup", () =>
{
  const guard = String.raw`
    export async function load(url, context, nextLoad)
    {
      if (/\/(?:src|dist)\/(?:audio|character|trinity|trinityal|sof)\//.test(url)
        || /\/(?:src|dist)\/global\/model\/(?!graph\/)/.test(url))
      {
        throw new Error("Shared debug contract import reached a domain or model: " + url);
      }
      return nextLoad(url, context);
    }
  `;
  const probe = spawnSync(process.execPath, [
    ...process.execArgv,
    "--experimental-loader", `data:text/javascript,${encodeURIComponent(guard)}`,
    "--input-type=module", "--eval", `
      import assert from "node:assert/strict";
      for (const name of ["document", "window", "navigator", "AudioContext", "webkitAudioContext", "Worker"])
      {
        Object.defineProperty(globalThis, name, {
          configurable: true,
          get() { throw new Error("Shared debug contract import touched " + name); }
        });
      }
      for (const name of ["fetch", "setTimeout", "setInterval", "requestAnimationFrame"])
      {
        globalThis[name] = () => { throw new Error("Shared debug contract import started " + name); };
      }
      const { ITr2DebugRenderable, ITr2DebugRenderer2 } = await import("@carbonenginejs/runtime/interfaces");
      const { CjsSchema } = await import("@carbonenginejs/runtime/schema");
      assert.equal(CjsSchema.getConstructor("ITr2DebugRenderable"), ITr2DebugRenderable);
      assert.equal(CjsSchema.getConstructor("ITr2DebugRenderer2"), ITr2DebugRenderer2);
    `
  ], {
    cwd: fileURLToPath(new URL("../../", import.meta.url)),
    encoding: "utf8"
  });
  assert.equal(probe.status, 0, probe.stderr || probe.stdout);
});

test("ITr2DebugRenderer2 declares every unique native operation as an abstract obligation", () =>
{
  const methods = [
    "HasOption", "IsSelected__Root", "IsSelected__Reference", "DrawLine",
    "DrawTriangle__VertexNormals", "DrawTriangle__FaceNormal",
    "DrawBox__MinMax", "DrawBox__Transform",
    "DrawSphere__Sphere", "DrawSphere__CenterRadius", "DrawSphere__Transform",
    "DrawSphere__TransformRadius", "DrawSphere__TransformCenterRadius",
    "DrawCylinder__TransformHeight", "DrawCylinder__Caps", "DrawCylinder__TransformCaps",
    "DrawCone__TransformRadius", "DrawCone__BaseFocal", "DrawCone__TransformAngle",
    "DrawCapsule__TransformHeight", "DrawCapsule__Caps",
    "DrawArrow", "DrawDoubleArrow", "DrawSphereArrow", "DrawAxis", "DrawExtrusionShape",
    "DrawText", "GetColorForOption", "SetColorForOption", "DrawAudioSpeaker"
  ];
  assert.equal(ITr2DebugRenderer2, DirectDebugRenderer);
  assert.equal(getRegisteredConstructor("ITr2DebugRenderer2"), ITr2DebugRenderer2);
  assert.deepEqual(Object.getOwnPropertyNames(ITr2DebugRenderer2.prototype), ["constructor", ...methods]);
  assert.equal(Object.getPrototypeOf(ITr2DebugRenderer2.prototype), ExposureRoot.prototype);
  assert.deepEqual(memberRows(ITr2DebugRenderer2), []);
  assert.deepEqual(propertyRows(ITr2DebugRenderer2), []);
  assert.deepEqual(Array.from(mappedInterfaces(ITr2DebugRenderer2)), [ExposureRoot]);
  class MissingRenderer extends ITr2DebugRenderer2 {}
  for (const renderer of [new ITr2DebugRenderer2(), new MissingRenderer()])
  {
    for (const method of methods)
    {
      assert.equal(MarkerTag("ITr2DebugRenderer2", method), "abstract");
      assert.throws(() => renderer[method](), new RegExp(`ITr2DebugRenderer2\\.${method}\\(.*\\) must be implemented`, "u"));
    }
  }
});

test("renderer composition preserves query booleans and caller-owned color output", () =>
{
  const calls = [];
  class Renderer
  {
    HasOption(owner, option)
    {
      calls.push(["option", owner, option]);
      return option === "enabled";
    }

    IsSelected__Root(owner)
    {
      calls.push(["selected", owner]);
      return false;
    }

    GetColorForOption(option)
    {
      calls.push(["getColor", option]);
      return vec4.fromValues(0.25, 0.5, 0.75, 1);
    }

    SetColorForOption(option, color)
    {
      calls.push(["setColor", option, color]);
    }
  }
  const implementations = ["HasOption", "IsSelected__Root", "GetColorForOption", "SetColorForOption"]
    .map(name => [name, Renderer.prototype[name]]);
  CjsSchema.exposure.inherit(ITr2DebugRenderer2)(Renderer, { kind: "class" });
  CjsSchema.exposure.mapInterface(ITr2DebugRenderer2)(Renderer);
  meta.define(Renderer, { name: "TestSharedDebugRendererQueries" });
  const renderer = new Renderer();
  for (const [name, implementation] of implementations) assert.equal(Renderer.prototype[name], implementation);
  const owner = {};
  const color = vec4.create();
  assert.equal(renderer.HasOption(owner, "disabled"), false);
  assert.equal(renderer.HasOption(owner, "enabled"), true);
  assert.equal(renderer.IsSelected__Root(owner), false);
  assert.deepEqual(Array.from(renderer.GetColorForOption("enabled")), [0.25, 0.5, 0.75, 1]);
  assert.equal(renderer.SetColorForOption("enabled", color), undefined);
  assert.deepEqual(calls, [
    ["option", owner, "disabled"], ["option", owner, "enabled"], ["selected", owner],
    ["getColor", "enabled"], ["setColor", "enabled", color]
  ]);
  assert.equal(calls[0][1], owner);
  assert.equal(calls[4][2], color);
  assert.equal(CjsGraph.cast(renderer, ITr2DebugRenderer2), renderer);
  assert.deepEqual(mappedInterfaces(Renderer), new Set([ExposureRoot, Renderer, ITr2DebugRenderer2]));
  assert.throws(() => renderer.DrawAxis(owner, mat4.create(), 0), /TestSharedDebugRendererQueries does not implement ITr2DebugRenderer2\.DrawAxis\(owner, transform, effect\)/u);
  assert.equal("GetRawRoot" in renderer, false);
});

test("each DrawSphere overload is its own method and keeps native argument order and identity", () =>
{
  const calls = [];
  const variants = [
    "DrawSphere__Sphere", "DrawSphere__CenterRadius", "DrawSphere__Transform",
    "DrawSphere__TransformRadius", "DrawSphere__TransformCenterRadius"
  ];
  class Renderer
  {
    DrawAxis(owner, transform, effect)
    {
      calls.push([owner, transform, effect]);
    }

    DrawText(font, position, color, format, ...args)
    {
      calls.push([font, position, color, format, ...args]);
    }
  }
  for (const name of variants)
  {
    Renderer.prototype[name] = function(...args)
    {
      calls.push([name, ...args]);
    };
  }
  CjsSchema.exposure.inherit(ITr2DebugRenderer2)(Renderer, { kind: "class" });
  meta.define(Renderer, { name: "TestSharedDebugRendererOverloads" });
  const renderer = new Renderer();
  const owner = Tr2DebugObjectReference.create__Object({});
  const transform = mat4.create();
  const center = vec3.fromValues(2, 3, 4);
  const sphere = vec4.fromValues(2, 3, 4, 5);
  const debugColor = Tr2DebugColor.create__Uint32(0xff00ff00);
  const overloads = [
    [owner, sphere, 8, 0, debugColor],
    [owner, center, 5, 8, 0, debugColor],
    [owner, transform, 8, 0, debugColor],
    [owner, transform, 5, 8, 0, debugColor],
    [owner, transform, center, 5, 8, 0, debugColor]
  ];
  for (let i = 0; i < variants.length; i++) assert.equal(renderer[variants[i]](...overloads[i]), undefined);
  assert.equal("DrawSphere" in renderer, false);
  for (let i = 0; i < overloads.length; i++)
  {
    assert.equal(calls[i][0], variants[i]);
    assert.equal(calls[i].length, overloads[i].length + 1);
    for (let j = 0; j < overloads[i].length; j++) assert.equal(calls[i][j + 1], overloads[i][j]);
  }
  renderer.DrawAxis(owner, transform, 2);
  assert.deepEqual(calls[5], [owner, transform, 2]);
  const textColor = vec4.fromValues(1, 1, 1, 1);
  renderer.DrawText(0, center, textColor, "%s %d", "marker", 7);
  assert.deepEqual(calls[6], [0, center, textColor, "%s %d", "marker", 7]);
  assert.equal(calls[6][1], center);
  assert.equal(calls[6][2], textColor);
});

test("Tr2DebugColor factories build Carbon's four words", () =>
{
  const fromWord = Tr2DebugColor.create__Uint32(0x80102030);
  assert.equal(fromWord.color, 0x80102030);
  assert.equal(fromWord.zFailColor, 0);
  // Each RGB channel gains 0.7f and clamps at one, all in float32; alpha stays.
  assert.equal(fromWord.colorSelected, 0x80c3d3e3);
  assert.equal(fromWord.zFailColorSelected, 0);

  const pair = Tr2DebugColor.create__Uint32ZFail(0xff000000, 0xffffffff);
  assert.equal(pair.colorSelected, 0xffb3b3b3);
  assert.equal(pair.zFailColorSelected, 0xffffffff);

  const fromColor = Tr2DebugColor.create__Color(vec4.fromValues(1, 0, 0, 1));
  assert.equal(fromColor.color, 0xffff0000);

  const explicit = Tr2DebugColor.create__ColorZFailSelected(
    vec4.fromValues(1, 0, 0, 1), vec4.fromValues(0, 1, 0, 1), vec4.fromValues(0, 0, 1, 1), vec4.fromValues(0, 0, 0, 0));
  assert.deepEqual([explicit.color, explicit.zFailColor, explicit.colorSelected, explicit.zFailColorSelected],
    [0xffff0000, 0xff00ff00, 0xff0000ff, 0]);
});

test("Tr2DebugObjectReference compares object and area as Carbon's operators do", () =>
{
  const object = {};
  const whole = Tr2DebugObjectReference.create__Object(object);
  const area = Tr2DebugObjectReference.create__ObjectArea(object, 3);
  assert.equal(whole.area, 0);
  assert.equal(whole.IsValid(), true);
  assert.equal(new Tr2DebugObjectReference().IsValid(), false);
  assert.equal(whole.Equals(Tr2DebugObjectReference.create__Object(object)), true);
  assert.equal(whole.NotEquals(area), true);
  assert.equal(getRegisteredClassName(Tr2DebugColor), "Tr2DebugColor");
  assert.equal(getRegisteredClassName(Tr2DebugObjectReference), "Tr2DebugObjectReference");
});
