// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildPartData.h
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildPartData.cpp
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildPartData_Blue.cpp
import { exposure as be } from "#be";
import { meta, type } from "#schema";
import { IEveSpaceObjectChild } from "../IEveSpaceObjectChild.js";

import { EveSpaceObjectChild } from "../EveSpaceObjectChild.js";
import { EveChildPartDataPartData } from "./EveChildPartDataPartData.js";


/**
 * Persistent modular-space-object state stored as an effect child.
 *
 * Carbon's header declares these members persistent, but its current Blue
 * exposure maps only the child interfaces. The explicit persistence metadata
 * below is the JavaScript adaptation required for the documented state to
 * survive a model values round trip.
 */
@be.define({
  name: "EveChildPartData",
  // EveChildPartData.h:13: the C++ base list, in Carbon's order.
  inherit: [ EveSpaceObjectChild ],
  // EveChildPartData_Blue.cpp:11-14, in Carbon's order.
  interfaces: [ EveSpaceObjectChild, IEveSpaceObjectChild ],
  members: [
    [ meta.ATTR, "faction", meta.PERSIST ],
    [ meta.ATTR, "race", meta.PERSIST ],
    [ meta.ATTR, "parts", meta.PERSIST ]
  ],
  chainTo: EveSpaceObjectChild
})
export class EveChildPartData extends EveSpaceObjectChild
{
  /** @carbon */
  @type.string
  faction = "";

  /** @carbon */
  @type.string
  race = "";

  /** @carbon */
  @type.object.embed.array("EveChildPartData::PartData")
  parts = [];

  /**
   * Returns the first monotonically available positive Carbon part tag.
   *
   * @returns {number} One more than the largest part ID in use, and at least 1.
   * @carbon
   */
  GetUnusedPartID()
  {
    let nextId = 1;

    const parts = this.parts;
    for (let i = 0; i < parts.length; i++)
    {
      const part = parts[i];
      const candidate = ((Number(part.partId) >>> 0) + 1) >>> 0;
      nextId = Math.max(nextId, candidate);
    }

    return nextId >>> 0;
  }

  /** @carbon */
  static PartData = EveChildPartDataPartData;
}

// EveChildPartData_Blue.cpp: native exposure.
