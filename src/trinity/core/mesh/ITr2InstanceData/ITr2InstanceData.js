import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Include/ITr2InstanceData.h
import { meta } from "#schema";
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
   * @param {number} _bufferIndex The instance buffer.
   * @param {number} _screenSize The screen size the slice is selected for.
   * @abstract
   * @carbon
   */
  GetInstanceData(_bufferIndex, _screenSize)
  {
  }

  /**
   * Returns the vertex declaration for one instance buffer.
   *
   * @param {number} _bufferIndex The instance buffer.
   * @abstract
   * @carbon
   */
  GetInstanceBufferVertexDeclaration(_bufferIndex)
  {
  }

  /**
   * Returns the local bounding box represented by one instance buffer.
   *
   * @adapted Carbon returns the box by value; it is copied into the caller's out.
   * @param {number} _bufferIndex The instance buffer.
   * @param {{ min: vec3, max: vec3 }} _out Receives the box.
   * @abstract
   * @carbon
   */
  GetInstanceBufferBoundingBox(_bufferIndex, _out)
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
  meta.decorateMethod(ITr2InstanceData, method, meta.abstract);
}
be.interface("ITr2InstanceData")(ITr2InstanceData);
