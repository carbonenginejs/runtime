import assert from "node:assert/strict";
import test from "node:test";
import "../../../npm/dist/trinity/index.js";
import "../../../npm/dist/sof/index.js";
import { EveSOFDataHullBooster } from "../../../npm/dist/sof/hull/EveSOFDataHullBooster.js";
import { EveSOFDataParameter } from "../../../npm/dist/sof/shared/EveSOFDataParameter.js";
import { EveSOFDataTexture } from "../../../npm/dist/sof/shared/EveSOFDataTexture.js";
import { BlackWriter } from "../../../npm/dist/blue/formats/black/BlackWriter.js";
import { BlackReader } from "../../../npm/dist/blue/formats/black/BlackReader.js";
import { CjsByteWriter } from "@carbonenginejs/resources/format";
import { blue } from "../../../npm/dist/blue/index.js";
import { ClassInfo } from "../../../npm/dist/blue/exposure/ClassInfo.js";
import { EDITFLAGS } from "../../../npm/dist/blue/exposure/consts/index.js";
import { documentObject } from "../../support/sofResMan.js";
import { StubResMan } from "../../support/stubResMan.js";

// Carbon EveSOFDataHullBooster exposes driveName, effectPath, parameters and textures
// (EveSOFData_Blue.cpp:722-733). No hull file in the exact build carries them, so a real hull reads their
// class defaults, and values set on its booster survive a Black write and read.
// Opt in with CJS_SOF_COMPARISON_BASE, e.g. http://localhost:5510/eve/3820848.
const resourceBase = process.env.CJS_SOF_COMPARISON_BASE;
const skip = resourceBase ? false : "set CJS_SOF_COMPARISON_BASE to an exact-build tools-core base";
const HULL = "dx9/model/spaceobjectfactory/hulls/af1_t1.black";

async function fetchRoute(route)
{
  const response = await fetch(resourceBase + route, { signal: AbortSignal.timeout(120000) });
  assert.equal(response.status, 200, route);
  return response;
}

function read(bytes)
{
  const reader = new BlackReader();
  reader.SetDoInitialize(false);
  const object = reader.ReadFromStream(bytes);
  assert.notEqual(object, null, reader.GetErrorMessage());
  return object;
}

function write(object)
{
  const out = new CjsByteWriter();
  new BlackWriter().WriteObjectToStream(object, { Write(bytes, size) { out.bytes(bytes.subarray(0, size)); return size; } });
  return out.toBytes();
}

function assertDefaults(booster)
{
  assert.equal(booster.driveName, "");
  assert.equal(booster.effectPath, "");
  assert.equal(booster.parameters.length, 0);
  assert.equal(booster.textures.length, 0);
}

test("EveSOFDataHullBooster persists Carbon's driveName, effectPath, parameters and textures rows", () =>
{
  const info = ClassInfo.exposeToBlue(EveSOFDataHullBooster);
  for (const name of [ "alwaysOn", "hasTrails", "driveName", "effectPath", "parameters", "textures", "items" ])
  {
    assert.ok(info.GetEntry(name, EDITFLAGS.PERSIST), name);
  }
});

test("a real hull's booster reads the new members through tools-core values and Black bytes", { skip }, async t =>
{
  const values = (await (await fetchRoute(`/resources/${HULL}?format=json`)).json()).object;
  assert.ok(values.booster.items.length > 0);
  for (const name of [ "driveName", "effectPath", "parameters", "textures" ]) assert.equal(name in values.booster, false, name);

  const fromValues = documentObject(values).booster;
  assert.equal(fromValues.constructor, EveSOFDataHullBooster);
  assert.equal(fromValues.items.length, values.booster.items.length);
  assertDefaults(fromValues);

  const previous = blue.resMan;
  blue.resMan = new StubResMan();
  t.after(() => { blue.resMan = previous; });

  const bytes = new Uint8Array(await (await fetchRoute(`/resources/${HULL}`)).arrayBuffer());
  const fromBlack = read(bytes).booster;
  assert.equal(fromBlack.constructor, EveSOFDataHullBooster);
  assert.equal(fromBlack.items.length, values.booster.items.length);
  assertDefaults(fromBlack);
  t.diagnostic(`${HULL}: ${fromBlack.items.length} booster items, new members at their class defaults`);
});

test("values set on a real hull's booster survive a Black write and read", { skip }, async t =>
{
  const previous = blue.resMan;
  blue.resMan = new StubResMan();
  t.after(() => { blue.resMan = previous; });

  const hull = read(new Uint8Array(await (await fetchRoute(`/resources/${HULL}`)).arrayBuffer()));
  const booster = hull.booster;
  booster.driveName = "ThrustCustom";
  booster.effectPath = "res:/graphics/effect/managed/space/booster/boostervolumetric.fx";
  const parameter = new EveSOFDataParameter();
  parameter.name = "CustomColor";
  parameter.value.set([ 1, 2, 3, 4 ]);
  booster.parameters.push(parameter);
  const texture = new EveSOFDataTexture();
  texture.name = "CustomMap";
  texture.resFilePath = "res:/texture/custom.dds";
  booster.textures.push(texture);

  const copy = read(write(hull)).booster;
  assert.equal(copy.driveName, "ThrustCustom");
  assert.equal(copy.effectPath, booster.effectPath);
  assert.equal(copy.parameters.length, 1);
  assert.equal(copy.parameters[0].constructor, EveSOFDataParameter);
  assert.equal(copy.parameters[0].name, "CustomColor");
  assert.deepEqual(Array.from(copy.parameters[0].value), [ 1, 2, 3, 4 ]);
  assert.equal(copy.textures.length, 1);
  assert.equal(copy.textures[0].constructor, EveSOFDataTexture);
  assert.equal(copy.textures[0].name, "CustomMap");
  assert.equal(copy.textures[0].resFilePath, "res:/texture/custom.dds");
  assert.equal(copy.items.length, booster.items.length);
});
