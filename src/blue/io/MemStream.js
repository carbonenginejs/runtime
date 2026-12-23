// Source: blue/src/BlueMemStream.h:30-105 (MemStream)
// Source: blue/src/BlueMemStream.cpp:1-274
// Source: blue/src/BlueMemStream_Blue.cpp:7-20 (BLUE_DEFINE, the exposure)
import { ICacheable } from "../interfaces/ICacheable.js";
import { meta, type } from "#schema";
import { exposure as be } from "#be";
import * as CcpLog from "#logging";
import { IBlueStream } from "../interfaces/IBlueStream.js";
import { IBlueMemStream } from "../interfaces/IBlueMemStream.js";

/**
 * `MemStream`: a memory stream, growing as it is written.
 *
 * Carbon: MemStream (blue/src/BlueMemStream.h:30-105)
 *
 * @adapted the buffer is a `Uint8Array` (empty where Carbon's `mData` is null) and JavaScript frees it; an allocation
 *   that fails throws, so Carbon's checks of `CCP_MALLOC` and `CCP_REALLOC` go.
 */
export class MemStream extends IBlueMemStream
{
  /**
   * `mData`: the buffer.
   *
   * @type {Uint8Array}
   */
  _data = new Uint8Array(0); // alloc: empty until the stream allocates

  /**
   * `mSize`: the stream's size in bytes.
   *
   * @type {number}
   */
  _size = 0;

  /**
   * `mAllocSize`: the buffer's size, or 0 when the buffer is not the stream's own.
   *
   * @type {number}
   */
  _allocSize = 0;

  /**
   * `mPosition`.
   *
   * @type {number}
   */
  _position = 0;

  /**
   * `mLocked`: whether `LockData` holds the buffer.
   *
   * @type {boolean}
   */
  _locked = false;

  /**
   * Frees the buffer the stream owns, which JavaScript does once nothing holds it.
   *
   * Carbon: ~MemStream (blue/src/BlueMemStream.cpp:35-39).
   *
   * @adapted JavaScript frees the buffer
   * @returns {void}
   */
  _Destructor()
  {
  }

  /**
   * `SetBuffer(ptr, size)`.
   *
   * Carbon: MemStream::SetBuffer (blue/src/BlueMemStream.cpp:45-72)
   *
   * @adapted a buffer the stream allocates is a new `Uint8Array`; the one it replaces is left to JavaScript to free
   * @param {Uint8Array|null} ptr The buffer, or null for one of `size` bytes the stream owns.
   * @param {number} size The size in bytes.
   * @returns {boolean} True.
   */
  SetBuffer(ptr, size)
  {
    let own;
    if (ptr === null)
    {
      ptr = new Uint8Array(size); // alloc: the stream's buffer
      own = true;
    }
    else
    {
      own = false;
    }

    this._data = ptr;
    this._size = size;
    this._allocSize = own ? size : 0;
    this._position = 0;
    this._locked = false;
    return true;
  }

  /**
   * `Grow(reqsize)`: makes the buffer at least `reqsize` bytes, doubling it.
   *
   * Carbon: MemStream::Grow (blue/src/BlueMemStream.cpp:74-108)
   *
   * Bug (BlueMemStream.cpp:77-80; Carbon known defect CE-262): a provided buffer has `mAllocSize` 0, never -1,
   * so the check for one never holds and a provided buffer is reallocated like the stream's own. Here it is copied
   * into a new buffer.
   *
   * @adapted the new buffer is a `Uint8Array` holding the old one's bytes, as `CCP_REALLOC` keeps them
   * @param {number} reqsize The size needed.
   * @returns {boolean} True.
   */
  _Grow(reqsize)
  {
    if (reqsize > this._allocSize)
    {
      if (this._allocSize === -1)
      {
        CcpLog.CCP_LOGERR("Couldn't grow a provided buffer.");
        return false;
      }
      let newAllocSize = this._allocSize * 2;
      if (reqsize > newAllocSize)
      {
        newAllocSize = reqsize;
      }
      const tmp = new Uint8Array(newAllocSize); // alloc: the grown buffer, which replaces the old one
      tmp.set(this._data.subarray(0, Math.min(this._data.length, newAllocSize)));
      this._data = tmp;
      this._allocSize = newAllocSize;
    }
    return true;
  }

  /**
   * `Read(dest, count)`: up to `count` bytes, or what is left when `count` is negative.
   *
   * Carbon: MemStream::Read (blue/src/BlueMemStream.cpp:110-126)
   *
   * @implemented
   * @param {Uint8Array} dest The buffer.
   * @param {number} count The number of bytes.
   * @returns {number} The number of bytes read.
   */
  Read(dest, count)
  {
    if (count < 0 || this._position + count > this._size)
    {
      count = this._size - this._position;
    }
    // CCP_ASSERT( count >= 0 ) is compiled out of the release build.
    dest.set(this._data.subarray(this._position, this._position + count));
    this._position += count;
    return count;
  }

  /**
   * `Write(source, count)`.
   *
   * Carbon: MemStream::Write (blue/src/BlueMemStream.cpp:128-146)
   *
   * @implemented
   * @param {Uint8Array} source The bytes.
   * @param {number} count The number of bytes.
   * @returns {number} The number of bytes written.
   */
  Write(source, count)
  {
    const newPos = this._position + count;
    if (newPos > this._size && !this._Grow(newPos))
    {
      return -1;
    }
    this._data.set(source.subarray(0, count), this._position);
    this._position = newPos;
    if (this._size < this._position)
    {
      this._size = this._position;
    }
    return count;
  }

  /**
   * `Seek(distance, method)`: growing the stream when the position is past its end.
   *
   * Carbon: MemStream::Seek (blue/src/BlueMemStream.cpp:148-180)
   *
   * Bug (BlueMemStream.cpp:159-160; Carbon known defect CE-263): from the end, the distance is subtracted, the
   * opposite of the other origins. The second past-the-end check (:168-172) cannot hold after the first.
   *
   * @adapted a negative position is kept as it is: Carbon's is a `size_t`, so it wraps to near 2^64, which an owned
   *   buffer cannot grow to (-1) and a provided one takes as its size; no buffer of that size exists here
   * @param {number} distance The distance.
   * @param {number} method An `IBlueStream.SeekOrigin`.
   * @returns {number} The new position, or -1.
   */
  Seek(distance, method)
  {
    let pos;
    if (method === IBlueStream.SeekOrigin.SO_BEGIN)
    {
      pos = distance;
    }
    else if (method === IBlueStream.SeekOrigin.SO_CURRENT)
    {
      pos = this._position + distance;
    }
    else
    {
      pos = this._size - distance;
    }

    if (pos > this._size)
    {
      if (!this._Grow(pos))
      {
        return -1;
      }
      this._size = pos;
    }
    if (pos > this._size)
    {
      CcpLog.CCP_LOGERR("Seeking past EOF, size=%d, seekpos=%d.", this._size, pos);
      return -1;
    }

    this._position = pos;
    return this._position;
  }

  /**
   * `SetSize(newsize)`: refused while the data is locked.
   *
   * Carbon: MemStream::SetSize (blue/src/BlueMemStream.cpp:182-204)
   *
   * @implemented
   * @param {number} newsize The size.
   * @returns {boolean} Whether it succeeded.
   */
  SetSize(newsize)
  {
    if (this._locked)
    {
      CcpLog.CCP_LOGERR("Cannot resize locked stream.");
      return false;
    }
    if (newsize > this._size && !this._Grow(newsize))
    {
      return false;
    }
    this._size = newsize;
    if (this._position > this._size)
    {
      this._position = this._size;
    }
    return true;
  }

  /**
   * `CopyFrom(source, count)`: not implemented in Carbon, which logs and returns -1.
   *
   * Carbon: MemStream::CopyFrom (blue/src/BlueMemStream.cpp:206-218)
   *
   * @implemented
   * @param {object} source The stream copied from.
   * @param {number} count The number of bytes.
   * @returns {number} -1.
   */
  CopyFrom(source, count)
  {
    CcpLog.CCP_LOGERR("CopyFrom not implemented yet");
    return -1;
  }

  /**
   * `GetPosition()`.
   *
   * Carbon: MemStream::GetPosition (blue/src/BlueMemStream.cpp:220-228)
   *
   * @implemented
   * @returns {number} The position.
   */
  GetPosition()
  {
    return this._position;
  }

  /**
   * `GetSize()`.
   *
   * Carbon: MemStream::GetSize (blue/src/BlueMemStream.cpp:230-238)
   *
   * @implemented
   * @returns {number} The size in bytes.
   */
  GetSize()
  {
    return this._size;
  }

  /**
   * `LockData(data, size)`: the buffer, which holds `GetSize()` bytes of data; `size` is unused, as in Carbon.
   *
   * Carbon: MemStream::LockData (blue/src/BlueMemStream.cpp:240-253)
   *
   * @adapted the buffer is the return value in place of Carbon's output pointer
   * @param {number} size Unused.
   * @returns {Uint8Array} The buffer.
   */
  LockData(size)
  {
    this._locked = true;
    return this._data;
  }

  /**
   * `UnlockData()`.
   *
   * Carbon: MemStream::UnlockData (blue/src/BlueMemStream.cpp:255-264)
   *
   * @implemented
   * @returns {boolean} True.
   */
  UnlockData()
  {
    this._locked = false;
    return true;
  }

  /**
   * `IsMemoryUsageKnown()`.
   *
   * Carbon: MemStream::IsMemoryUsageKnown (blue/src/BlueMemStream.cpp:266-269)
   *
   * @implemented
   * @returns {boolean} True.
   */
  IsMemoryUsageKnown()
  {
    return true;
  }

  /**
   * `GetMemoryUsage()`: the buffer's size, 0 for a provided buffer.
   *
   * Carbon: MemStream::GetMemoryUsage (blue/src/BlueMemStream.cpp:271-274)
   *
   * @implemented
   * @returns {number} Bytes.
   */
  GetMemoryUsage()
  {
    return this._allocSize;
  }
}

// size_t is INT64 (BlueTypeTraits.h:84).
// size_t, uint64_t on the platforms Carbon builds for: UINT64 (BlueTypeTraits.h:51, :82-86).
meta.decorateField(MemStream, "_size", type.uint64);
meta.decorateField(MemStream, "_position", type.uint64);
be.define({
  name: "MemStream",
  inherit: [ IBlueMemStream, ICacheable ],
  interfaces: [ MemStream, IBlueMemStream, IBlueStream, ICacheable ],
  members: [
    [ be.ATTR, "size", be.READ, "_size" ],
    [ be.ATTR, "pos", be.READ, "_position" ]
  ]
})(MemStream);
