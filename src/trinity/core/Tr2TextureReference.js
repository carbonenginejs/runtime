// Source: trinity/trinity/Tr2TextureReference.h
// Source: trinity/trinity/Tr2TextureReference.cpp
// Source: trinity/trinity/Tr2TextureReference_Blue.cpp
import { exposure as be } from "#be";
// Hand-maintained from Carbon source.
//
// Carbon holds its AL texture by value. Create/Destroy mutate that value;
// owners broadcast its native event after each change.
import { Tr2Event } from "./Tr2Event.js";
import { type } from "#schema";
import { ITr2TextureProvider } from "./ITr2TextureProvider.js";
import { Tr2TextureAL } from "../../trinityal/Tr2TextureAL/index.js";

/**
 * Holds one engine texture so it can be published through a variable store
 * and observed for replacement.
 */
@be.define({
  name: "Tr2TextureReference",
  // Tr2TextureReference.h:17-18: the C++ base list, in Carbon's order.
  inherit: [ ITr2TextureProvider ],
  // Tr2TextureReference_Blue.cpp:10-23, in Carbon's order.
  interfaces: [ ITr2TextureProvider ],
  members: [
    [ be.PROP_RO, "width" ],
    [ be.PROP_RO, "height" ],
    [ be.PROP_RO, "depth" ],
    [ be.PROP_RO, "type" ],
    [ be.PROP_RO, "mipCount" ],
    [ be.PROP_RO, "format" ],
    [ be.PROP_RO, "arraySize" ],
    [ be.PROP_RO, "name" ],
    [ be.METHOD, "Save", be.WRAP ]
  ]
})
export class Tr2TextureReference extends ITr2TextureProvider
{

  /**
   * m_texture (Tr2TextureReference.h:40): the AL texture, held by value.
   * @type {Tr2TextureAL}
   * @carbon
   */
  @type.object.embed("Tr2TextureAL")
  texture = new Tr2TextureAL();

  /**
   * The texture-change event, held by value (Tr2TextureReference.h:41); its listeners carry the subscriptions.
   * Carbon's OnTextureChangeEvent is an alias of Tr2Event<> (ITr2TextureProvider.h:14), so the class is Tr2Event.
   * @type {Tr2Event}
   * @carbon
   */
  @type.object.embed("Tr2Event")
  onTextureChange = new Tr2Event();

  /**
   * Texture width; native readonly Blue property.
   *
   * @implemented
   * @returns {number} Current texture description value.
   */
  @type.uint32
  get width()
  {
    return this.GetWidth();
  }

  /**
   * Texture height; native readonly Blue property.
   *
   * @implemented
   * @returns {number} Current texture description value.
   */
  @type.uint32
  get height()
  {
    return this.GetHeight();
  }

  /**
   * Texture depth; native readonly Blue property.
   *
   * @implemented
   * @returns {number} Current texture description value.
   */
  @type.uint32
  get depth()
  {
    return this.GetDepth();
  }

  /**
   * Texture type; native readonly Blue property.
   *
   * @implemented
   * @returns {number} Current texture description value.
   */
  @type.uint32
  get type()
  {
    return this.GetType();
  }

  /**
   * Number of mip levels; native readonly Blue property.
   *
   * @implemented
   * @returns {number} Current texture description value.
   */
  @type.uint32
  get mipCount()
  {
    return this.GetMipCount();
  }

  /**
   * Pixel format; native readonly Blue property.
   *
   * @implemented
   * @returns {number} Current texture description value.
   */
  @type.uint32
  get format()
  {
    return this.GetFormat();
  }

  /**
   * Number of textures in the array; native readonly Blue property.
   *
   * @implemented
   * @returns {number} Current texture description value.
   */
  @type.uint32
  get arraySize()
  {
    return this.GetArraySize();
  }

  /**
   * Texture name; native readonly Blue property.
   *
   * @implemented
   * @returns {string} Current texture description value.
   */
  @type.string
  get name()
  {
    return this.GetName();
  }

  /**
   * Returns the borrowed native by-value texture (Tr2TextureReference.cpp:11-14).
   *
   * @returns {Tr2TextureAL} The referenced texture.
   * @implemented
   * @carbon
   */
  GetTexture()
  {
    return this.texture;
  }

  /**
   * Returns the owned native change event (Tr2TextureReference.cpp:16-19).
   *
   * @returns {Tr2Event} The event broadcast when the texture changes.
   * @implemented
   * @carbon
   */
  OnTextureChange()
  {
    return this.onTextureChange;
  }

  /**
   * Existing compatibility wrapper for callers awaiting direct native value mutation.
   * This method has no Tr2TextureReference donor (only Tr2TransientTextureReference
   * has SetTexture); cloud owners use GetTexture().Create/Destroy and Broadcast.
   *
   * @param {Tr2TextureAL|null} texture The texture to copy; null leaves an empty texture. The old one is destroyed and the change is broadcast.
   */
  SetTexture(texture)
  {
    const next = texture ? new Tr2TextureAL({ copy: texture }) : new Tr2TextureAL();
    this.texture.Destroy();
    this.texture = next;
    this.onTextureChange.Broadcast();
  }

  /**
   * Texture width, or 0 with no texture (Carbon GetWidth, cpp:65-68).
   *
   * @returns {number} The width in pixels, or 0.
   * @implemented
   * @carbon
   */
  GetWidth()
  {
    return this.texture ? this.texture.GetDesc().GetWidth() : 0;
  }

  /**
   * Texture height, or 0 with no texture (Carbon GetHeight, cpp:70-73).
   *
   * @returns {number} The height in pixels, or 0.
   * @implemented
   * @carbon
   */
  GetHeight()
  {
    return this.texture ? this.texture.GetDesc().GetHeight() : 0;
  }

  /**
   * Texture depth, or 0 with no texture (Carbon GetDepth, cpp:75-78).
   *
   * @returns {number} The depth, or 0.
   * @implemented
   * @carbon
   */
  GetDepth()
  {
    return this.texture ? this.texture.GetDesc().GetDepth() : 0;
  }

  /**
   * Texture type, or 0 with no texture (Carbon GetType, cpp:80-83).
   *
   * @returns {number} The texture type, or 0.
   * @implemented
   * @carbon
   */
  GetType()
  {
    return this.texture ? this.texture.GetDesc().GetType() : 0;
  }

  /**
   * Mip level count, or 0 with no texture (Carbon GetMipCount, cpp:85-88).
   *
   * @returns {number} The mip count, or 0.
   * @implemented
   * @carbon
   */
  GetMipCount()
  {
    return this.texture ? this.texture.GetDesc().GetMipCount() : 0;
  }

  /**
   * Array size, or 0 with no texture (Carbon GetArraySize, cpp:90-93).
   *
   * @returns {number} The array size, or 0.
   * @implemented
   * @carbon
   */
  GetArraySize()
  {
    return this.texture ? this.texture.GetDesc().GetArraySize() : 0;
  }

  /**
   * Pixel format, or 0 with no texture (Carbon GetFormat, cpp:95-98).
   *
   * @returns {number} The pixel format, or 0.
   * @implemented
   * @carbon
   */
  GetFormat()
  {
    return this.texture ? this.texture.GetDesc().GetFormat() : 0;
  }

  /**
   * Texture debug name, or "" with no texture (Carbon GetName, cpp:100-104).
   *
   * @returns {string} The debug name, or "".
   * @implemented
   * @carbon
   */
  GetName()
  {
    return this.texture ? this.texture.GetName() ?? "" : "";
  }

  /**
   * Saves the referenced texture to disk; needs texture readback and ImageIO saving, neither ported here.
   *
   * @param {...*} _args Carbon's arguments; unused, the method throws.
   * @throws {Error} Always.
   * @notImplemented not yet ported: returns a value error for an invalid texture and a runtime error when the map
   *   fails; else maps the texture for reading, copies its rows into an ImageIO::HostBitmap, and saves that with
   *   ImageIO::SaveImage through a ResFile opened at the path resolved for writing, or returns an OS error when the
   *   file cannot be opened
   */
  Save(..._args)
  {
    throw new Error("Tr2TextureReference.Save is not implemented in CarbonEngineJS.");
  }

}

