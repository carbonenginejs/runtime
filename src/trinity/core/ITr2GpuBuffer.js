import { IRoot } from "../../blue/exposure/IRoot.js";
// Source: trinity/trinity/Include/ITr2GpuBuffer.h:13-25
import { meta } from "#schema";
import { exposure as be } from "#be";

/** Native GPU-buffer contract: a Blue object that wraps one or more Tr2BufferAL. */
export class ITr2GpuBuffer extends IRoot
{
  /**
   * Returns the AL buffer; an implementation holding several (TriGeometryRes)
   * picks one by index.
   *
   * @abstract
   * @param {number} _index Buffer index.
   * @returns {object|null} The Tr2BufferAL, or null.
   * @carbon
   */
  @meta.abstract
  GetGpuBuffer(_index)
  {
  }
}

be.interface("ITr2GpuBuffer")(ITr2GpuBuffer);
