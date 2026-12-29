import test from "node:test";
import assert from "node:assert/strict";
import { getRegisteredClassName } from "../../npm/dist/blue/exposure/className.js";
import { INotify } from "../../npm/dist/blue/exposure/interfaces/INotify.js";
import { getClassRegistrations } from "../../npm/dist/blue/exposure/registry.js";
import "../../npm/dist/trinity/index.js";
import "../../npm/dist/sof/index.js";
import "../../npm/dist/audio/index.js";
import "@carbonenginejs/resources";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";

import { EDITFLAGS } from "../../npm/dist/blue/exposure/consts/index.js";
import { classRows } from "../support/classRows.js";
const { memberRows } = classRows(ClassInfo);

// A NOTIFY member calls OnModified when it changes. A class that declares one
// and inherits INotify's abstract OnModified throws "<Class>.OnModified must be
// implemented." the first time the member changes (EveChildInstanceContainer,
// EveEffectRoot2/EvePlanet and EveChildPlug all did, 2026-10-13).
test("every registered class with NOTIFY members implements OnModified", () =>
{
  const abstract = INotify.prototype.OnModified;
  const missing = [];
  for (const { type: Type } of getClassRegistrations())
  {
    if (typeof Type !== "function" || Type.prototype.OnModified !== abstract) continue;
        const notify = (memberRows(Type) ?? []).filter(member => member.edit && ((member.editFlags & EDITFLAGS.NOTIFY) !== 0)).map(member => member.name);
    if (notify.length) missing.push(`${getRegisteredClassName(Type)} (${notify.join(", ")})`);
  }
  assert.deepEqual(missing, []);
});
