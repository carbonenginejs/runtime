import { IRoot } from "../../../../blue/exposure/IRoot.js";
// Source: trinity/trinity/Eve/SpaceObject/Attachments/IEveSpaceObjectDecalOwner.h
import { CjsSchema, meta } from "#schema";
import { exposure as be } from "#be";


/** Contract for an object that owns space-object decals (h:7-11). */
export class IEveSpaceObjectDecalOwner extends IRoot
{

  /**
   * Adds one decal (h:10).
   *
   * @abstract
   * @param {EveSpaceObjectDecal} _newDecal
   * @carbon
   */
  AddDecal(_newDecal)
  {
  }
}

CjsSchema.decorateMethod(IEveSpaceObjectDecalOwner, "AddDecal", meta.abstract);
be.interface({
  name: "IEveSpaceObjectDecalOwner",
  inherit: [ IRoot ]
})(IEveSpaceObjectDecalOwner);
