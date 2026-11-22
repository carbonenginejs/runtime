// type.wpath: a path held in a std::wstring. Black keeps narrow and wide
// string tables, and a member's declaration alone decides which one its
// 2-byte index reads (STDWSTRING reads the wide one).
import assert from "node:assert/strict";
import test from "node:test";
import { carbonTypeOfEntry } from "../../npm/dist/blue/schema/types/index.js";
import { classRows } from "../support/classRows.js";
import { CjsBlackFormat } from "../../npm/dist/blue/formats/black/index.js";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { VarEntry } from "../../npm/dist/global/blueexposure/VarEntry.js";
import { memberFacts } from "../../npm/dist/global/blueexposure/type.js";
import { VARTYPE } from "../../npm/dist/global/consts/blue.js";
import { EveSOFDataHullLightSetTexturedPointLight } from "../../npm/dist/sof/index.js";
import { clientResources } from "../support/clientResources.js";
const { fieldRow } = classRows(ClassInfo, carbonTypeOfEntry);

const sofData = await clientResources();

test("wpath maps to STDWSTRING and keeps its path meaning", () =>
{
  // EveSOFData_Blue.cpp:1094 maps m_data.texturePath, a std::wstring.
  const field = fieldRow(EveSOFDataHullLightSetTexturedPointLight, "texturePath");
  assert.deepEqual([ carbonTypeOfEntry(field).kind, field.options.accepts ], [ "wpath", [ "TriTextureRes" ] ]);
  assert.equal(ClassInfo.exposeToBlue(EveSOFDataHullLightSetTexturedPointLight).entries.get("texturePath").type, VARTYPE.STDWSTRING);
  assert.equal(memberFacts({ kind: "path", accepts: [] }, "value").type, VARTYPE.STDSTRING);
});

test("the client's data.black textured point light path reads from the wide table", { skip: sofData.skip ?? false }, async () =>
{
  const bytes = await sofData.Read("res:/dx9/model/spaceobjectfactory/data.black");
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const lights = [];
  const seen = new Set(), stack = [ CjsBlackFormat.readRuntime(buffer).root ];
  while (stack.length)
  {
    const value = stack.pop();
    if (!value || typeof value !== "object" || ArrayBuffer.isView(value) || seen.has(value)) continue;
    seen.add(value);
    if (value instanceof EveSOFDataHullLightSetTexturedPointLight) lights.push(value);
    for (const item of value instanceof Map ? value.values() : Object.values(value)) stack.push(item);
  }
  assert.ok(lights.length > 0, "textured point lights in data.black");
  const paths = new Set(lights.map(light => light.texturePath));
  // Wide index 16; the narrow table's index 16 is "EveSOFDataGenericString".
  assert.ok(paths.has("dynamic:/hangarvideos"), [ ...paths ].join(", "));
  assert.equal(paths.has("EveSOFDataGenericString"), false);
});
