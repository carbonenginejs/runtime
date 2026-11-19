import { IRoot } from "../../../../blue/exposure/IRoot.js";
// Source: trinity/trinity/Include/ITr2InstanceData.h
import { CjsSchema, meta } from "#schema";
import { exposure as be } from "#be";


/** Contract for a provider of instance-stream data and layout metadata. */
export class ITr2InstanceData extends IRoot
{

  /**
   * Whether the provider's instance stream is ready for batch collection.
   *
   * @abstract
   * @carbon
   */
  IsInstanceDataReady()
  {
  }

  /**
   * Returns one realized instance-buffer slice for a screen-size selection.
   *
   * @abstract
   * @carbon
   */
  GetInstanceData(_bufferIndex, _screenSize)
  {
  }

  /**
   * Returns the vertex declaration for one instance buffer.
   *
   * @abstract
   * @carbon
   */
  GetInstanceBufferVertexDeclaration(_bufferIndex)
  {
  }

  /**
   * Returns the local bounding box represented by one instance buffer.
   *
   * @abstract
   * @carbon
   */
  GetInstanceBufferBoundingBox(_bufferIndex)
  {
  }
}

for (const method of [
  "IsInstanceDataReady",
  "GetInstanceData",
  "GetInstanceBufferVertexDeclaration",
  "GetInstanceBufferBoundingBox"
])
{
  CjsSchema.decorateMethod(ITr2InstanceData, method, meta.abstract);
}
be.interface("ITr2InstanceData")(ITr2InstanceData);
