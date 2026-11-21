import test from "node:test";
import assert from "node:assert/strict";
import { getRegisteredClassName } from "../../npm/dist/global/blueexposure/className.js";
import { INotify } from "../../npm/dist/blue/exposure/INotify.js";
import { getClassRegistrations } from "../../npm/dist/global/blueexposure/registry.js";
import "../../npm/dist/trinity/index.js";
import "../../npm/dist/sof/index.js";
import "../../npm/dist/audio/index.js";
import "../../npm/dist/resource/index.js";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../npm/dist/blue/schema/types/index.js";
import { EDITFLAGS } from "../../npm/dist/global/consts/blue.js";
import { classRows } from "../support/classRows.js";
const { memberRows } = classRows(ClassInfo, carbonTypeOfEntry);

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
        const notify = (memberRows(Type) ?? []).filter(member => member.edit && ((member.flags & EDITFLAGS.NOTIFY) !== 0)).map(member => member.name);
    if (notify.length) missing.push(`${getRegisteredClassName(Type)} (${notify.join(", ")})`);
  }
  assert.deepEqual(missing, []);
});
