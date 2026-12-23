// Source: trinity/trinityal/Tr2MemoryCounterAL.h
// Source: trinity/trinityal/Tr2MemoryCounterAL.cpp
//
// An estimate of the video memory one AL resource holds, folded into running
// totals while the resource lives and taken back out when it is released.
//
// Carbon's DX11/DX12 buffers, textures and swap chains own one of these
// (`Tr2BufferALDx11.h`, `Tr2TextureALDx11.h`, `Tr2SwapChainALDx11.h`); the stub
// backend does not.
//
// Adapted: C++ move construction and move assignment transfer ownership of the
// counted bytes and leave the source at zero. JavaScript has no moves, so they
// are `create__Move` and `Assign__Move`, and the destructor's `Reset` is reached
// through `Destruct`.
//
// The file declares its methods by call rather than decorator because the
// layer is imported straight from source by its tests and raw Node cannot parse
// decorator syntax.

import { BeClasses } from "#exposure/registry";
import { meta } from "#schema";
import { isNumber } from "#utils/is";
import { Tr2MsaaDesc } from "./Tr2HalHelperStructures/Tr2MsaaDesc.js";
import { CcpStaticStatisticsEntry } from "../global/statistics/CcpStaticStatisticsEntry.js";
import { CcpStatisticsType_t } from "../global/consts/ccpStatistics.js";

// Tr2MemoryCounterAL.cpp:6-9: the estimated GPU memory totals.
const gpuMemoryTotalEst = new CcpStaticStatisticsEntry("Trinity/AL/gpuMemoryEst/total", false, CcpStatisticsType_t.CST_MEMORY, "Total estimated GPU memory");
const gpuMemoryBufferEst = new CcpStaticStatisticsEntry("Trinity/AL/gpuMemoryEst/buffers", false, CcpStatisticsType_t.CST_MEMORY, "Total estimated buffer GPU memory");
const gpuMemoryTextureEst = new CcpStaticStatisticsEntry("Trinity/AL/gpuMemoryEst/textures", false, CcpStatisticsType_t.CST_MEMORY, "Total estimated texture GPU memory");
const gpuMemoryOtherEst = new CcpStaticStatisticsEntry("Trinity/AL/gpuMemoryEst/other", false, CcpStatisticsType_t.CST_MEMORY, "Total estimated GPU memory (neither buffer nor textures)");

/**
 * One resource's contribution to the estimated GPU memory totals.
 *
 * Carbon: Tr2MemoryCounterAL (trinity/trinityal/Tr2MemoryCounterAL.h:7)
 *
 * @adapted JavaScript has no moves, so the move constructor and move assignment are create__Move and Assign__Move
 */
export class Tr2MemoryCounterAL
{
  /**
   * `Tr2MemoryCounterAL::MemoryType` (`Tr2MemoryCounterAL.h:10-17`).
   *
   * @implemented
   */
  static MemoryType = Object.freeze({
    /** Counted nowhere: system memory is not a GPU estimate. */
    SYSTEM_MEMORY: 0,

    /** Counted in "Trinity/AL/gpuMemoryEst/buffers". */
    BUFFER: 1,

    /** Counted in "Trinity/AL/gpuMemoryEst/textures". */
    TEXTURE: 2,

    /** Counted in "Trinity/AL/gpuMemoryEst/other". */
    OTHER: 3
  });

  /**
   * m_memoryType
   *
   * @implemented
   */
  _memoryType = Tr2MemoryCounterAL.MemoryType.SYSTEM_MEMORY;

  /**
   * m_size
   *
   * @implemented
   */
  _size = 0;

  /**
   * Builds a counter holding nothing.
   *
   * Carbon: Tr2MemoryCounterAL::Tr2MemoryCounterAL (trinity/trinityal/Tr2MemoryCounterAL.cpp:12-16)
   */
  constructor()
  {
  }

  /**
   * Takes over another counter's bytes, leaving it at zero.
   *
   * Carbon: Tr2MemoryCounterAL::Tr2MemoryCounterAL( Tr2MemoryCounterAL&& ) (trinity/trinityal/Tr2MemoryCounterAL.cpp:18-23)
   *
   * Like the C++ move constructor this does NOT touch the totals: the bytes the
   * source already counted are simply now this counter's to release.
   *
   * @adapted JavaScript has no move constructor, so a static takes the other counter's bytes
   * @param {Tr2MemoryCounterAL} other The counter to take from.
   * @returns {Tr2MemoryCounterAL} The new counter.
   */
  static create__Move(other)
  {
    const counter = new Tr2MemoryCounterAL();

    counter._memoryType = other._memoryType;
    counter._size = other._size;
    other._size = 0;

    return counter;
  }

  /**
   * Ends this object, once: its C++ destruction, level by level.
   *
   * Thin public entry. Carbon's class is not an IRoot, so it does not take IRoot's Destruct.
   *
   * @param {*} [options] Handed to an OnDestruct, where a class below this one has one.
   * @returns {boolean} True if it ran; false on a second call.
   */
  Destruct(options)
  {
    return BeClasses.graph.desMan._End(this, options);
  }

  /**
   * Releases what the counter holds, as the C++ destructor does.
   *
   * Carbon: ~Tr2MemoryCounterAL (trinity/trinityal/Tr2MemoryCounterAL.cpp:25-28)
   *
   * @adapted JavaScript has no deterministic destructor; the owner calls this
   *   when it releases the resource.
   * Carbon: ~Tr2MemoryCounterAL (trinity/trinityal/Tr2MemoryCounterAL.cpp:25-28).
   * @adapted Existing JS cleanup runs through graph dispatch; ownership and callers are unchanged.
   */
  _Destructor()
  {
    this.Reset();
  }

  /**
   * Replaces this counter's bytes with another's, leaving it at zero.
   *
   * Carbon: Tr2MemoryCounterAL::operator=( Tr2MemoryCounterAL&& ) (trinity/trinityal/Tr2MemoryCounterAL.cpp:30-42)
   *
   * @adapted JavaScript cannot overload `=`.
   * @param {Tr2MemoryCounterAL} other The counter to take from.
   * @returns {Tr2MemoryCounterAL} This counter.
   */
  Assign__Move(other)
  {
    if (this === other) return this;

    this.Reset();

    this._memoryType = other._memoryType;
    this._size = other._size;
    other._size = 0;

    return this;
  }

  /**
   * Carbon's overloaded Set: a byte size, or a bitmap with an optional
   * multisample description.
   *
   * Carbon: Tr2MemoryCounterAL::Set (trinity/trinityal/Tr2MemoryCounterAL.cpp:44-83)
   *
   * @adapted C++ picks the overload from the static type. Here the second
   *   argument is a Number exactly when it is a size, so the route is an exact
   *   check; engine code calls `Set__Size` or `Set__Bitmap`.
   * @param {number} memoryType A `MemoryType` value.
   * @param {number|object} sizeOrBitmap Bytes, or a `Tr2BitmapDimensions`.
   * @param {Tr2MsaaDesc} [msaa] The multisample description, with a bitmap.
   * @returns {void}
   */
  Set(memoryType, sizeOrBitmap, msaa)
  {
    if (isNumber(sizeOrBitmap)) return this.Set__Size(memoryType, sizeOrBitmap);

    return this.Set__Bitmap(memoryType, sizeOrBitmap, msaa);
  }

  /**
   * Counts a raw byte size under a memory type.
   *
   * Carbon: Tr2MemoryCounterAL::Set( MemoryType, size_t ) (trinity/trinityal/Tr2MemoryCounterAL.cpp:44-55)
   *
   * @implemented
   * @param {number} memoryType A `MemoryType` value.
   * @param {number} size Bytes.
   */
  Set__Size(memoryType, size)
  {
    this.Reset();

    this._memoryType = memoryType;
    this._size = size;
    if (!this._size) return;

    this._UpdateCounters(size | 0);
  }

  /**
   * Counts the bytes of a bitmap, every mip of every array slice, per sample.
   *
   * Carbon: Tr2MemoryCounterAL::Set( MemoryType, const Tr2BitmapDimensions&, const Tr2MsaaDesc& ) (trinity/trinityal/Tr2MemoryCounterAL.cpp:71-83)
   *
   * @implemented
   * @param {number} memoryType A `MemoryType` value.
   * @param {object} bitmap A `Tr2BitmapDimensions`.
   * @param {Tr2MsaaDesc} [msaa] The multisample description; one sample by default.
   */
  Set__Bitmap(memoryType, bitmap, msaa = new Tr2MsaaDesc())
  {
    this.Reset();

    this._memoryType = memoryType;
    this._size = 0;

    const mult = bitmap.GetArraySize() * Math.max(msaa.samples, 1);
    for (let i = 0; i < bitmap.GetTrueMipCount(); ++i)
    {
      this._size += bitmap.GetMipSize(i) * mult;
    }

    this._UpdateCounters(this._size | 0);
  }

  /**
   * Adds bytes to what this counter holds.
   *
   * Carbon: Tr2MemoryCounterAL::Grow (trinity/trinityal/Tr2MemoryCounterAL.cpp:57-61)
   *
   * @implemented
   * @param {number} size Bytes to add.
   */
  Grow(size)
  {
    this._size += size;
    this._UpdateCounters(size | 0);
  }

  /**
   * Takes bytes off what this counter holds.
   *
   * Carbon: Tr2MemoryCounterAL::Shrink (trinity/trinityal/Tr2MemoryCounterAL.cpp:63-69)
   *
   * Quirk (Tr2MemoryCounterAL.cpp:63-69; Carbon known defect CE-406):
   * `CCP_ASSERT( size <= m_size )` is the only guard and is compiled out of a
   * shipping build, after which the unsigned subtraction wraps. The totals
   * still lose the whole size, and the later Reset's int32_t cast adds the
   * overshoot back. JavaScript has no unsigned wrap here, so the size goes
   * negative instead and the totals move the same way; nothing is clamped.
   *
   * @adapted JavaScript numbers do not wrap, so an over-large shrink goes negative where Carbon's size_t wraps
   * @param {number} size Bytes to remove.
   */
  Shrink(size)
  {
    this._size -= size;
    this._UpdateCounters(-(size | 0));
  }

  /**
   * Gives back everything this counter holds.
   *
   * Carbon: Tr2MemoryCounterAL::Reset (trinity/trinityal/Tr2MemoryCounterAL.cpp:85-93)
   *
   * @implemented
   */
  Reset()
  {
    if (!this._size) return;

    this._UpdateCounters(-(this._size | 0));
    this._size = 0;
  }

  /**
   * Applies a signed change to the totals for this counter's memory type.
   *
   * Carbon: Tr2MemoryCounterAL::UpdateCounters (trinity/trinityal/Tr2MemoryCounterAL.cpp:95-114)
   *
   * Quirk (Tr2MemoryCounterAL.h:35, Tr2MemoryCounterAL.cpp:54-91; Carbon known
   * defect CE-406): the change is an int32_t and every caller casts its size_t
   * to it, so one resource of 2 GiB or more is miscounted. The callers' `| 0`
   * is that cast.
   *
   * @implemented
   * @param {number} inc The signed change in bytes.
   */
  _UpdateCounters(inc)
  {
    switch (this._memoryType)
    {
      case Tr2MemoryCounterAL.MemoryType.SYSTEM_MEMORY:
        return;

      case Tr2MemoryCounterAL.MemoryType.BUFFER:
        gpuMemoryBufferEst.Add(inc);
        break;

      case Tr2MemoryCounterAL.MemoryType.TEXTURE:
        gpuMemoryTextureEst.Add(inc);
        break;

      case Tr2MemoryCounterAL.MemoryType.OTHER:
        gpuMemoryOtherEst.Add(inc);
        break;

      default:
        break;
    }

    gpuMemoryTotalEst.Add(inc);
  }
}

// States: MemoryType and m_memoryType/m_size are Tr2MemoryCounterAL.h:7; className is the registered name this port adds. The class is
// adapted because its methods are.
meta.define({ name: "Tr2MemoryCounterAL", carbon: "Tr2MemoryCounterAL" })(Tr2MemoryCounterAL);
