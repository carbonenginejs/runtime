// Source: trinity/trinityal/Tr2HalHelperStructures.h
import { meta } from "#schema";
// Source: trinity/trinityal/Tr2HalHelperStructures.cpp
//
// ONE FOLDER PER DONOR HEADER. Carbon declares six types in this header, and a
// C++ header is an include unit rather than a class container. Splitting them one
// per file keeps every class findable by its own name without inventing anything:
// the folder still names the donor, so each file has something to be diffed
// against. It also makes an unported sibling visible as a missing FILE, which is
// how two of these were found absent.

/**
 * A box within a texture, in pixels.
 *
 * Carbon's aggregate declares no initializers (Tr2HalHelperStructures.h:49-77).
 * Its "not set" sentinel `0xffffffff` belongs to the owner: Tr2TextureSubresource's
 * constructors fill its box with it (Tr2HalHelperStructures.cpp:24,33,47) and
 * `HasBox` tests for it (cpp:159-161).
 *
 * @carbon
 */
export class Tr2TextureCoordBox
{
  /**
   * Carbon leaves it unset.
   * @type {number}
   * @carbon
   */
  left = 0;

  /**
   * Carbon leaves it unset.
   * @type {number}
   * @carbon
   */
  top = 0;

  /**
   * Carbon leaves it unset.
   * @type {number}
   * @carbon
   */
  front = 0;

  /**
   * Carbon leaves it unset.
   * @type {number}
   * @carbon
   */
  right = 0;

  /**
   * Carbon leaves it unset.
   * @type {number}
   * @carbon
   */
  bottom = 0;

  /**
   * Carbon leaves it unset.
   * @type {number}
   * @carbon
   */
  back = 0;

  /**
   * Width of the box.
   *
   * @implemented
   * @returns {number} Right minus left.
   * @carbon
   */
  GetWidth()
  {
    return this.right - this.left;
  }

  /**
   * Height of the box.
   *
   * @implemented
   * @returns {number} Bottom minus top.
   * @carbon
   */
  GetHeight()
  {
    return this.bottom - this.top;
  }

  /**
   * Depth of the box.
   *
   * @implemented
   * @returns {number} Back minus front.
   * @carbon
   */
  GetDepth()
  {
    return this.back - this.front;
  }

  /**
   * Whether two boxes cover the same region.
   *
   * @implemented
   * @renamed operator==
   * @param {Tr2TextureCoordBox} other The box to compare with.
   * @returns {boolean} True when every coordinate matches.
   * @carbon
   */
  Equals(other)
  {
    return this.left === other.left &&
      this.top === other.top &&
      this.front === other.front &&
      this.right === other.right &&
      this.bottom === other.bottom &&
      this.back === other.back;
  }
}

// States: Tr2HalHelperStructures.h:58-74. Carbon subtracts unsigned words, so an inverted box wraps; the JavaScript difference goes negative.
meta.define("Tr2TextureCoordBox")(Tr2TextureCoordBox);
