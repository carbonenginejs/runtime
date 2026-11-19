import { IRoot } from "../../../blue/exposure/IRoot.js";
// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/IEveSpaceObjectAttachmentOwner.h
import { CjsSchema, meta } from "#schema";
import { exposure as be } from "#be";


/** Contract for an object that owns space-object attachments (h:7-12). */
export class IEveSpaceObjectAttachmentOwner extends IRoot
{

  /**
   * Adds one attachment (h:10).
   *
   * @abstract
   * @param {IEveSpaceObjectAttachment} _attachment
   * @carbon
   */
  AddAttachment(_attachment)
  {
  }

  /**
   * Removes every attachment (h:11).
   *
   * @abstract
   * @carbon
   */
  ClearAttachments()
  {
  }
}

CjsSchema.decorateMethod(IEveSpaceObjectAttachmentOwner, "AddAttachment", meta.abstract);
CjsSchema.decorateMethod(IEveSpaceObjectAttachmentOwner, "ClearAttachments", meta.abstract);
be.interface({
  name: "IEveSpaceObjectAttachmentOwner",
  inherit: [ IRoot ]
})(IEveSpaceObjectAttachmentOwner);
