// Source: trinity/trinity/Tr2VirtualAllocator.h
// Source: trinity/trinity/Tr2VirtualAllocator.cpp
import { type, meta } from "#schema";

/**
 * Allocates aligned virtual byte ranges, reclaiming frees and expanding by reserved blocks.
 * @adapted No own teardown hook: native Tr2VirtualAllocator.cpp:59-63 clears/destroys a VMA virtual block; this port acquires no VMA handle and stores only GC-owned span/reservation records (header:41-49).
 * @carbon
 */
export class Tr2VirtualAllocator
{
  /** @carbon */
  _blockSize = 0;

  /** @carbon */
  _maxSize = 0;

  /** @carbon */
  _currentSize = 0;

  /** @carbon */
  _allocatedMemory = 0;

  /** @carbon */
  _reservedBlocks = [];

  /**
   * Adapted: ordered free spans replace VMA's native virtual-block handle.
   *
   * @carbon
   */
  block = [];

  /**
   * Reserve the maximum address space, then expose the initial block count.
   * Adapted: JavaScript spans replace VMA; Carbon's reservations and size rules remain.
   *
   * @param {number} blockSize Bytes each Expand exposes; a power of two.
   * @param {number} maxSize Maximum address-space size in bytes; a multiple of `blockSize`.
   * @param {number} initialSize Bytes exposed at construction; a multiple of `blockSize`, at most `maxSize`.
   * @throws {RangeError} When the sizes break those rules.
   */
  constructor(blockSize, maxSize, initialSize)
  {
    if (!Number.isSafeInteger(blockSize) || blockSize <= 0 || !Number.isInteger(Math.log2(blockSize))
      || !Number.isSafeInteger(maxSize) || maxSize < blockSize || maxSize % blockSize !== 0
      || !Number.isSafeInteger(initialSize) || initialSize < 0 || initialSize > maxSize || initialSize % blockSize !== 0)
    {
      throw new RangeError("Tr2VirtualAllocator requires a power-of-two block and block-aligned sizes.");
    }
    this._blockSize = blockSize;
    this._maxSize = maxSize;
    this.block = [ { offset: 0, size: maxSize } ];
    for (let index = 0; index < maxSize / blockSize; index += 1)
    {
      const allocation = {};
      this.Allocate(blockSize, 1, allocation);
      this._reservedBlocks.push(allocation);
    }
    this._reservedBlocks.reverse();
    while (this._currentSize < initialSize) this.Expand();
  }

  /**
   * Exposes the lowest reserved block, or returns false at the maximum size.
   *
   * @returns {boolean} False when no reserved block is left.
   * @implemented
   * @carbon
   */
  Expand()
  {
    if (this._reservedBlocks.length === 0) return false;
    this._currentSize += this._blockSize;
    this.Free(this._reservedBlocks[this._reservedBlocks.length - 1]);
    this._reservedBlocks.pop();
    return true;
  }

  /**
   * Allocate a range and fill Carbon's VirtualAllocation output record.
   *
   * @adapted best-fit free spans replace VMA MIN_MEMORY; VMA's internal tie
   *   ordering is not reproduced. Non-power-of-two alignments reserve Carbon's
   *   extra alignment-minus-one bytes before manually aligning the result.
   * @param {number} size Requested bytes, excluding padding.
   * @param {number} alignment Required byte alignment.
   * @param {object} result Output with allocation, offset and size.
   * @returns {boolean} Whether a range was reserved.
   * @carbon
   */
  Allocate(size, alignment, result)
  {
    if (!Number.isSafeInteger(size) || size <= 0 || !Number.isSafeInteger(alignment) || alignment <= 0) return false;
    const powerOfTwo = Number.isInteger(Math.log2(alignment));
    const reservedSize = size + (powerOfTwo ? 0 : alignment - 1);
    const reservedAlignment = powerOfTwo ? alignment : 1;
    let best = -1;
    let bestOffset = 0;
    for (let index = 0; index < this.block.length; index += 1)
    {
      const span = this.block[index];
      const offset = Math.ceil(span.offset / reservedAlignment) * reservedAlignment;
      if (offset + reservedSize > span.offset + span.size) continue;
      if (best === -1 || span.size < this.block[best].size)
      {
        best = index;
        bestOffset = offset;
      }
    }
    if (best === -1) return false;

    const span = this.block[best];
    const end = span.offset + span.size;
    this.block.splice(best, 1);
    if (bestOffset > span.offset)
    {
      this.block.splice(best, 0, { offset: span.offset, size: bestOffset - span.offset });
      best += 1;
    }
    if (bestOffset + reservedSize < end)
    {
      this.block.splice(best, 0, { offset: bestOffset + reservedSize, size: end - bestOffset - reservedSize });
    }
    result.allocation = { offset: bestOffset, size: reservedSize };
    result.offset = Math.ceil(bestOffset / alignment) * alignment;
    result.size = size;
    this._allocatedMemory += size;
    return true;
  }

  /**
   * Reclaim the complete reserved span and subtract its requested byte count.
   *
   * @adapted coalescing adjacent JavaScript spans replaces vmaVirtualFree.
   * @param {object} allocation The result `Allocate` filled: its `allocation` span and requested `size`.
   * @carbon
   */
  Free(allocation)
  {
    const span = allocation.allocation;
    let index = 0;
    while (index < this.block.length && this.block[index].offset < span.offset) index += 1;
    this.block.splice(index, 0, { offset: span.offset, size: span.size });
    if (index > 0 && this.block[index - 1].offset + this.block[index - 1].size === span.offset)
    {
      this.block[index - 1].size += span.size;
      this.block.splice(index, 1);
      index -= 1;
    }
    const current = this.block[index];
    const next = this.block[index + 1];
    if (next && current.offset + current.size === next.offset)
    {
      current.size += next.size;
      this.block.splice(index + 1, 1);
    }
    this._allocatedMemory -= allocation.size;
  }

  /**
   * Bytes exposed by each successful Expand.
   *
   * @returns {number} The block size in bytes.
   * @implemented
   * @carbon
   */
  GetBlockSize()
  {
    return this._blockSize;
  }

  /**
   * Maximum virtual address-space size.
   *
   * @returns {number} The maximum size in bytes.
   * @implemented
   * @carbon
   */
  GetMaxSize()
  {
    return this._maxSize;
  }

  /**
   * Currently exposed capacity, including free spans.
   *
   * @returns {number} The current size in bytes.
   * @implemented
   * @carbon
   */
  GetCurrentSize()
  {
    return this._currentSize;
  }

  /**
   * Requested bytes held by clients, excluding padding and reserved blocks.
   *
   * @returns {number} The allocated bytes.
   * @implemented
   * @carbon
   */
  GetAllocatedMemory()
  {
    return this._allocatedMemory - this._reservedBlocks.length * this._blockSize;
  }
}

meta.decorateField(Tr2VirtualAllocator, "_blockSize", type.uint64);
meta.decorateField(Tr2VirtualAllocator, "_maxSize", type.uint64);
meta.decorateField(Tr2VirtualAllocator, "_currentSize", type.uint64);
meta.decorateField(Tr2VirtualAllocator, "_allocatedMemory", type.uint64);
meta.define("Tr2VirtualAllocator")(Tr2VirtualAllocator);
