// The Trinity index hands TriDevice the classes a texture's preparation reaches (TriDevice.registerClasses).
import "../../../npm/dist/trinity/index.js";
import { BeClasses } from "../../../npm/dist/blue/exposure/registry.js";
import { blue } from "../../../npm/dist/blue/index.js";
import { PixelFormat } from "../../../npm/dist/trinityal/consts/index.js";
import assert from "node:assert/strict";
import { test, beforeEach, afterEach } from "node:test";

import { normalizeResourcePath } from "../../../npm/dist/blue/services/path.js";
import { num } from "../../../npm/dist/global/math/num.js";
import { BlueResMan } from "../../../npm/dist/blue/index.js";
import {
  ParseColor,
  RasterizeSolidColor,
  RegisterSolidColorTexture,
  SolidColorTextureConstructor,
  TriTextureRes
} from "../../../npm/dist/trinity/resources/index.js";

function countingManager()
{
  const counter = { reads: 0 };
  const resMan = new BlueResMan({
    source: { Read() { counter.reads += 1; return new Uint8Array(0); } }
  });
  blue.resMan = resMan;
  return { resMan, counter };
}

test("ParseColor follows Carbon's stream extraction, including the empty-alpha quirk", () =>
{
  assert.deepEqual(ParseColor("1,0.5,0,1"), [ 1, 0.5, 0, 1 ]);
  // `>>` skips whitespace before numbers and before the comma character.
  assert.deepEqual(ParseColor(" 1 , 2,3 ,4"), [ 1, 2, 3, 4 ]);
  assert.deepEqual(ParseColor("1e1,-.5,+2,3"), [ 10, -0.5, 2, 3 ]);
  // Not at eof after alpha.
  assert.equal(ParseColor("1,2,3,4 "), null);
  assert.equal(ParseColor("1,2,3,4,5"), null);
  // A missing separator or a non-number.
  assert.equal(ParseColor("1,2,3"), null);
  assert.equal(ParseColor("a,1,1,1"), null);
  assert.equal(ParseColor(""), null);
  // quirk: alpha extraction fails at end of stream, eofbit is set, value is 0.
  assert.deepEqual(ParseColor("1,2,3,"), [ 1, 2, 3, 0 ]);
});

test("RasterizeSolidColor writes Carbon's half-float bitmap", () =>
{
  const bitmap = RasterizeSolidColor("dynamic:/color/2,0.1,0,1");
  assert.equal(bitmap.GetFormat(), PixelFormat.PIXEL_FORMAT_R16G16B16A16_FLOAT, "Carbon's format exactly");
  assert.equal(bitmap.GetWidth(), 1);
  assert.equal(bitmap.GetHeight(), 1);

  const raw = bitmap.GetRawData();
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const channel = index => num.fromHalfFloat(view.getUint16(index * 2, true));

  // Above one survives: Carbon's texture is float, not clamped.
  assert.equal(channel(0), 2);
  // Half-float, as Carbon's Float_16 is.
  assert.equal(channel(1), num.fromHalfFloat(num.toHalfFloat(0.1)));
  assert.notEqual(channel(1), Math.fround(0.1));
  assert.equal(RasterizeSolidColor("res:/texture.dds"), null);
  assert.equal(RasterizeSolidColor("dynamic:/color/1,2"), null);
});

test("dynamic:/color resolves through its constructor, shares by query, and never reads a source", async () =>
{
  const { resMan, counter } = countingManager();
  RegisterSolidColorTexture(resMan);

  const red = resMan.GetResource("dynamic:/color/1,0,0,1");
  assert.equal(BeClasses.DynamicCast(red, TriTextureRes), red);
  assert.equal(red.IsGood(), true);
  const raw = red.GetBitmap().GetRawData();
  assert.equal(new DataView(raw.buffer, raw.byteOffset, raw.byteLength).getUint16(0, true), num.toHalfFloat(1));
  assert.equal(resMan.GetResource("dynamic:/color/1,0,0,1"), red);
  assert.notEqual(resMan.GetResource("dynamic:/color/0,1,0,1"), red);

  await resMan.Ready(red);
  await assert.rejects(resMan.LoadObject("dynamic:/color/1,0,0,1"), /is a resource, not an object/u);
  assert.equal(counter.reads, 0);
});

test("dynamic constructor names are lowercased and can be unregistered", () =>
{
  const { resMan } = countingManager();
  const built = [];
  resMan.RegisterResourceConstructor("Probe", {
    IsCacheable() { return false; },
    GetResource(query)
    {
      built.push(query);
      const resource = new TriTextureRes();
      resource.Initialize(`dynamic:/probe/${query}`);
      return resource;
    }
  });
  resMan.GetResource("dynamic:/PROBE/Some/Query");
  // Only the constructor name is lowercased: the query keeps its authored case,
  // because base64 gradient queries depend on it (BlueFileUtil.cpp:33-59).
  assert.deepEqual(built, [ "Some/Query" ]);

  resMan.UnregisterResourceConstructor("PROBE");
  assert.equal(resMan.GetResource("dynamic:/probe/other"), null);
});

test("an unknown dynamic name and a constructor yielding nothing give null, as Carbon's (BlueResMan.cpp:225-235)", () =>
{
  const { resMan } = countingManager();
  assert.equal(resMan.GetResource("dynamic:/nothing/here"), null);
  resMan.RegisterResourceConstructor("empty", { GetResource() { return null; }, IsCacheable() { return false; } });
  assert.equal(resMan.GetResource("dynamic:/empty/x"), null);
  assert.throws(() => resMan.RegisterResourceConstructor("", { GetResource() {} }), TypeError);
});

test("a malformed dynamic colour fails without falling back to a source read", async () =>
{
  const { resMan, counter } = countingManager();
  RegisterSolidColorTexture(resMan);

  const broken = resMan.GetResource("dynamic:/color/1,2");
  assert.equal(broken.IsPrepared(), true);
  assert.equal(broken.IsGood(), false);
  assert.equal(resMan.GetResourceStatus(broken).error.code, "CJS_TEXTURE_PROCEDURAL_PATH_INVALID");
  // A resource is GetResource's; LoadObject returns objects only.
  await assert.rejects(resMan.LoadObject("dynamic:/color/1,2"), /is a resource, not an object/u);
  assert.equal(counter.reads, 0);
});

test("dynamic paths keep their query, as Carbon's NormalizeResPath does", () =>
{
  // Only the name is lowercased; case, `+` and repeated slashes survive.
  assert.equal(normalizeResourcePath("dynamic:/Color/AbC+dE//fG"), "dynamic:/color/AbC+dE//fG");
  assert.equal(normalizeResourcePath("dynamic:/GRADIENT_1d/AaBb=="), "dynamic:/gradient_1d/AaBb==");
  // A backslash AT the separator becomes a slash; the one after `dynamic:` does not.
  assert.equal(normalizeResourcePath("dynamic:\\Color\\AbC"), "dynamic:\\color/AbC");
  // No query: the whole path is the name.
  assert.equal(normalizeResourcePath("dynamic:/COLOR"), "dynamic:/color");
  // An ordinary resource path is still lowercased and collapsed.
  assert.equal(normalizeResourcePath("res:/Texture//Ship.DDS"), "res:/texture/ship.dds");
});

test("a dynamic constructor registered under a backslash path still resolves", () =>
{
  const { resMan } = countingManager();
  const queries = [];
  resMan.RegisterResourceConstructor("probe", {
    IsCacheable() { return false; },
    GetResource(query)
    {
      queries.push(query);
      const resource = new TriTextureRes();
      resource.Initialize("dynamic:/probe/x");
      return resource;
    }
  });
  resMan.GetResource("dynamic:\\Probe\\KeepMe");
  assert.deepEqual(queries, [ "KeepMe" ]);
});

test("each dynamic constructor declares its cache policy; Carbon's default is not to keep it", async () =>
{
  const { IBlueDynamicResourceConstructor } = await import("../../../npm/dist/blue/index.js");
  const { GradientTextureConstructor } = await import("../../../npm/dist/trinity/resources/procedural/GradientTextureConstructor.js");

  // Carbon inserts every dynamic resource CACHING_NOT_ALLOWED (BlueResMan.cpp:233).
  assert.equal(new IBlueDynamicResourceConstructor().IsCacheable(), false);
  assert.equal(new GradientTextureConstructor().IsCacheable(), false);
  // A solid colour is four numbers; it is kept for good.
  assert.equal(new SolidColorTextureConstructor().IsCacheable(), true);
});

test("a script constructor is a callable given the query; a throw or no answer gives null (BlueResMan.cpp:308-311, :1051-1072)", async () =>
{
  const { ClassInfo } = await import("../../../npm/dist/blue/index.js");
  const { resMan } = countingManager();
  const queries = [];
  resMan.RegisterScriptResourceConstructor("Script", query =>
  {
    queries.push(query);
    const resource = new TriTextureRes();
    resource.Initialize("dynamic:/script/" + query);
    return resource;
  });
  assert.notEqual(resMan.GetResource("dynamic:/script/AbC"), null);
  assert.deepEqual(queries, [ "AbC" ]);

  resMan.RegisterScriptResourceConstructor("throws", () => { throw new Error("script failed"); });
  assert.equal(resMan.GetResource("dynamic:/throws/x"), null);
  resMan.RegisterScriptResourceConstructor("none", () => null);
  assert.equal(resMan.GetResource("dynamic:/none/x"), null);

  // Carbon's exposed name maps to the script form (BlueResMan_Blue.cpp:346-348).
  const row = ClassInfo.exposeToBlue(BlueResMan).pyMethodTable.find(method => method.name === "RegisterResourceConstructor");
  assert.equal(row.key, "RegisterScriptResourceConstructor");
});

let previousManager;
beforeEach(() => { previousManager = blue.resMan; });
afterEach(() => { try { blue.resMan.Clear(); } finally { blue.resMan = previousManager; } });
