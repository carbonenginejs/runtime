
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
   * m_buffer: the AL buffer, uncreated until a buffer is set.
   *
   * @carbon
   */
  _buffer = new Tr2BufferAL();

  /**
   * The held buffer; the index is ignored, as Carbon ignores it (cpp:6-9).
   *
   * @implemented
   * @param {number} [_index] Unused.
   * @returns {Tr2BufferAL} The AL buffer, uncreated until one is set.
   * @carbon
   */
  GetGpuBuffer(_index = 0)
  {
    return this._buffer;
  }

  /**
   * Copies the held value (cpp:11-14); explicit reset replaces its C++ destructor.
   *
   * @adapted JavaScript has no value members or copy assignment: the copy held before is destroyed explicitly and a
   *   new copy made; a null argument, which callers pass for Carbon's default-constructed Tr2BufferAL, makes an
   *   uncreated copy
   * @param {Tr2BufferAL|null} buffer The AL buffer.
   * @returns {void}
   * @carbon
   */
  SetGpuBuffer(buffer)
  {
    const next = new Tr2BufferAL({ copy: buffer });
    this._buffer.Destroy();
    this._buffer = next;
  }
}
