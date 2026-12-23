
import { exposure as be } from "#be";
// Source: trinity/trinity/Tr2RuntimeGpuBuffer.h
// Source: trinity/trinity/Tr2RuntimeGpuBuffer.cpp
import { Tr2BufferAL } from "../../../trinityal/Tr2BufferAL/index.js";
// Hand-maintained from Carbon source; the AL buffer is backend-private state.
import { ITr2GpuBuffer } from "../ITr2GpuBuffer.js";

/**
 * An ITr2GpuBuffer over one runtime AL buffer: what `Tr2Effect::SetParameter`
 * wraps a `Tr2BufferAL` in so a buffer parameter can hold it.
 */
@be.define({
  name: "Tr2RuntimeGpuBuffer",
  // Tr2RuntimeGpuBuffer.h:8-9: the C++ base list, in Carbon's order.
  inherit: [ ITr2GpuBuffer ],
  // Tr2RuntimeGpuBuffer_Blue.cpp:11-13, in Carbon's order.
  interfaces: [ ITr2GpuBuffer ],
  members: []
})
export class Tr2RuntimeGpuBuffer extends ITr2GpuBuffer
{
  /**
   * m_buffer: the AL buffer, or null for Carbon's default-constructed one.
   *
   * @carbon
   */
  _buffer = null;

  /**
   * The held buffer; the index is ignored, as Carbon ignores it (cpp:6-9).
   *
   * @implemented
   * @param {number} [_index] Unused.
   * @returns {object|null} The AL buffer.
   * @carbon
   */
  GetGpuBuffer(_index = 0)
  {
    return this._buffer;
  }

  /**
   * Copies the held value (cpp:11-14); explicit reset replaces its C++ destructor.
   *
   * @adapted JavaScript has no destructors or value members: the copy held before is destroyed explicitly, and the
   *   member is a reference that is null where Carbon holds a default-constructed Tr2BufferAL. A null argument clears
   *   the member; Carbon's reference parameter cannot be null
   * @param {object|null} buffer The AL buffer.
   * @returns {void}
   * @carbon
   */
  SetGpuBuffer(buffer)
  {
    const next = buffer ? new Tr2BufferAL({ copy: buffer }) : null;
    if (this._buffer) this._buffer.Destroy();
    this._buffer = next;
  }
}
