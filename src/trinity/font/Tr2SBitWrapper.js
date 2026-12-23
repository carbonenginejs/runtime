import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Font/Tr2SBit.h
// Source: trinity/trinity/Font/Tr2SBit.cpp
// Source: trinity/trinity/Font/Tr2Sbit_Blue.cpp
// Maintained browser-font adapter; native interfaces retain their Carbon names.
import { type } from "#schema";
import { TelemetryZone } from "../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../global/statistics/trinityTelemetryCategory.js";

/**
 * Carbon's `RGBA::BlendOverAlpha` (Tr2FontMeasurer.cpp:1427-1442), for the
 * pixel at `index`: the source colour `col` with alpha `sourceAlpha` over the
 * destination, both straight alpha. A transparent destination or an opaque
 * source is replaced.
 *
 * @param {Uint8Array} bytes Destination RGBA bytes.
 * @param {number} index Byte offset of the pixel.
 * @param {number} col Packed source colour; red in the low byte.
 * @param {number} sourceAlpha Source alpha, 0-255.
 * @returns {void}
 */
function blendOverAlpha(bytes, index, col, sourceAlpha)
{
  const red = col & 255, green = (col >>> 8) & 255, blue = (col >>> 16) & 255;
  const destinationAlpha = bytes[index + 3];

  if (!destinationAlpha || sourceAlpha === 255)
  {
    bytes[index] = red; bytes[index + 1] = green; bytes[index + 2] = blue; bytes[index + 3] = sourceAlpha;
    return;
  }
  if (!sourceAlpha) return;

  const scaledAlpha = 255 * (destinationAlpha + sourceAlpha) - destinationAlpha * sourceAlpha;
  bytes[index] = (bytes[index] * destinationAlpha * (255 - sourceAlpha) + 255 * red * sourceAlpha) / scaledAlpha;
  bytes[index + 1] = (bytes[index + 1] * destinationAlpha * (255 - sourceAlpha) + 255 * green * sourceAlpha) / scaledAlpha;
  bytes[index + 2] = (bytes[index + 2] * destinationAlpha * (255 - sourceAlpha) + 255 * blue * sourceAlpha) / scaledAlpha;
  bytes[index + 3] = scaledAlpha / 255;
}

/**
 * Models Carbon's cached font-glyph wrapper, including placement coordinates and buffer-copy entry points.
 * @adapted No own teardown hook: native Font/Tr2SBit.cpp:15-21 releases a FreeType node only when manager exists; this browser wrapper acquires neither manager nor node, only GC-owned glyph data.
 */
@be.define({
  name: "Tr2SBitWrapper",
  // Tr2SBit.h:19: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // Tr2Sbit_Blue.cpp:9-70, in Carbon's order.
  members: [
    [ be.ATTR, "x", be.READ ],
    [ be.ATTR, "y", be.READ ],
    [ be.PROP_RO, "xOffset" ],
    [ be.PROP_RO, "yOffset" ],
    [ be.PROP_RO, "width" ],
    [ be.PROP_RO, "height" ],
    [ be.PROP_RO, "xadvance" ],
    [ be.PROP_RO, "yadvance" ],
    [ be.METHOD, "ToBuffer", be.WRAP ],
    [ be.METHOD, "ToBufferWithUnderline", be.WRAP ]
  ]
})
export class Tr2SBitWrapper extends IRoot
{

  /** x (int) [READ] */
  @type.int32
  x = 0;

  /** y (int) [READ] */
  @type.int32
  y = 0;

  /**
   * Browser-rasterized equivalent of the native FTC_SBit record.
   *
   * @carbon
   */
  sbit = null;

  /**
   * Face identifier owned by the font manager.
   *
   * @carbon
   */
  faceId = 0;

  /**
   * The pixel size the glyph was rasterized at.
   *
   * Ours: Carbon's wrapper has no such field (Tr2SBit.h:73-78); its
   * `ToBufferWithUnderline` reads the face's underline metrics through
   * `faceId` (Tr2SBit.cpp:80-81). A browser font exposes none, so the
   * underline is estimated from this size instead.
   */
  fontSize = 12;

  /**
   * Blue "xOffset" [READ] (Tr2Sbit_Blue.cpp:23-26): GetXOffset. @returns {number} Bitmap left offset.
   *
   * @implemented
   */
  @type.int32
  get xOffset()
  {
    return this.GetXOffset();
  }

  /**
   * Blue "yOffset" [READ] (Tr2Sbit_Blue.cpp:28-31): GetYOffset. @returns {number} Bitmap top offset.
   *
   * @implemented
   */
  @type.int32
  get yOffset()
  {
    return this.GetYOffset();
  }

  /**
   * Blue "width" [READ] (Tr2Sbit_Blue.cpp:33-36): GetWidth. @returns {number} Bitmap width.
   *
   * @implemented
   */
  @type.int32
  get width()
  {
    return this.GetWidth();
  }

  /**
   * Blue "height" [READ] (Tr2Sbit_Blue.cpp:38-41): GetHeight. @returns {number} Bitmap height.
   *
   * @implemented
   */
  @type.int32
  get height()
  {
    return this.GetHeight();
  }

  /**
   * Blue "xadvance" [READ] (Tr2Sbit_Blue.cpp:43-47): GetXAdvance. @returns {number} Horizontal advance.
   *
   * @implemented
   */
  @type.int32
  get xadvance()
  {
    return this.GetXAdvance();
  }

  /**
   * Blue "yadvance" [READ] (Tr2Sbit_Blue.cpp:49-53): GetYAdvance. @returns {number} Vertical advance.
   *
   * @implemented
   */
  @type.int32
  get yadvance()
  {
    return this.GetYAdvance();
  }

  /**
   * Returns the cached glyph width.
   *
   * @implemented
   * @returns {number} The glyph bitmap's width in pixels.
   * @carbon
   */
  GetWidth()
  {
    return this.sbit.width;
  }

  /**
   * Returns the cached glyph height.
   *
   * @implemented
   * @returns {number} The glyph bitmap's height in pixels.
   * @carbon
   */
  GetHeight()
  {
    return this.sbit.height;
  }

  /**
   * Returns the cached glyph left.
   *
   * @implemented
   * @returns {number} The glyph's left bearing in pixels.
   * @carbon
   */
  GetXOffset()
  {
    return this.sbit.left;
  }

  /**
   * Returns the cached glyph top.
   *
   * @implemented
   * @returns {number} The glyph's top bearing in pixels.
   * @carbon
   */
  GetYOffset()
  {
    return this.sbit.top;
  }

  /**
   * Returns the cached glyph xadvance.
   *
   * @implemented
   * @returns {number} The horizontal advance in pixels.
   * @carbon
   */
  GetXAdvance()
  {
    return this.sbit.xadvance;
  }

  /**
   * Returns the cached glyph yadvance.
   *
   * @implemented
   * @returns {number} The vertical advance in pixels.
   * @carbon
   */
  GetYAdvance()
  {
    return this.sbit.yadvance;
  }

  /**
   * Copies browser grayscale coverage with Carbon's clipped, bottom-origin placement.
   *
   * @adapted typed byte views replace the Python writable-buffer interface.
   * @param {ArrayBuffer|ArrayBufferView} buffer The destination RGBA pixels.
   * @param {number} width The destination width in pixels.
   * @param {number} height The destination height in pixels.
   * @param {number} pitch The destination row length in bytes, at least four bytes per pixel.
   * @param {number} x The pen x.
   * @param {number} y The pen y, from the bottom.
   * @param {number} color The packed colour.
   */
  ToBuffer(buffer, width, height, pitch, x, y, color)
  {
    const bytes = new Uint8Array(buffer.buffer ?? buffer, buffer.byteOffset ?? 0, buffer.byteLength); // alloc: byte view of caller-owned bitmap storage; does not copy pixels
    if (![width, height, pitch].every(value => Number.isInteger(value) && value >= 0) || width * 4 > pitch || height * pitch > bytes.byteLength) throw new RangeError("Invalid glyph destination dimensions.");
    Tr2SBitWrapper.sBit_To_RGBABuffer(bytes, width, height, pitch, this.sbit, x, y, color);
  }

  /**
   * Carbon's free function `SBit_To_RGBABuffer` (declared Tr2SBit.h:14,
   * defined Tr2FontMeasurer.cpp:1459-1567): blends a glyph's coverage into a
   * bottom-origin RGBA buffer, clipped, colour alpha modulated by coverage,
   * blended over the destination.
   *
   * @adapted a static here, as the casing rule names it; only the 8-bit
   *   grayscale branch, since browser sbits are never 1-bit.
   * @param {Uint8Array} bytes Destination RGBA bytes.
   * @param {number} dWidth Destination width in pixels.
   * @param {number} dHeight Destination height in pixels.
   * @param {number} dPitch Destination row pitch in bytes.
   * @param {object} sbit The sbit record.
   * @param {number} left Pen x.
   * @param {number} top Pen y, bottom-origin.
   * @param {number} col Packed colour, as Carbon's `RGBA::col`.
   * @returns {void}
   */
  static sBit_To_RGBABuffer(bytes, dWidth, dHeight, dPitch, sbit, left, top, col)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "SBit_To_RGBABuffer");
    left += sbit.left;
    top = dHeight - (top + sbit.top);

    const alpha = col >>> 24;
    for (let row = Math.max(0, -top); row < Math.min(sbit.height, dHeight - top); row++)
    {
      for (let column = Math.max(0, -left); column < Math.min(sbit.width, dWidth - left); column++)
      {
        const gray = sbit.buffer[row * sbit.pitch + column];
        if (!gray) continue;

        blendOverAlpha(bytes, (top + row) * dPitch + (left + column) * 4, col, (alpha * (gray + 1)) >> 8);
      }
    }
    TelemetryZone.end(zone);
  }

  /**
   * Carbon's free function `Underline_To_RGBABuffer` (declared Tr2SBit.h:15,
   * defined Tr2FontMeasurer.cpp:1569-1600): blends a solid underline of the
   * given width and thickness into a bottom-origin RGBA buffer, clipped.
   *
   * @adapted a static here, as the casing rule names it.
   * @param {Uint8Array} bytes Destination RGBA bytes.
   * @param {number} dWidth Destination width in pixels.
   * @param {number} dHeight Destination height in pixels.
   * @param {number} dPitch Destination row pitch in bytes.
   * @param {number} left Start x.
   * @param {number} top Top y, bottom-origin.
   * @param {number} width Length in pixels.
   * @param {number} thickness Thickness in pixels.
   * @param {number} col Packed colour, as Carbon's `RGBA::col`.
   * @returns {void}
   */
  static underline_To_RGBABuffer(bytes, dWidth, dHeight, dPitch, left, top, width, thickness, col)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Underline_To_RGBABuffer");
    top = dHeight - top;

    for (let line = 0; line < thickness; line++)
    {
      const dLine = top + line;
      if (dLine < 0 || dLine >= dHeight) continue;

      for (let pixel = 0; pixel < width; pixel++)
      {
        const dCol = left + pixel;
        if (dCol < 0 || dCol >= dWidth) continue;

        blendOverAlpha(bytes, dLine * dPitch + dCol * 4, col, col >>> 24);
      }
    }
    TelemetryZone.end(zone);
  }

  /**
   * Draws the glyph and underline with native blending and extra spacing.
   * Carbon bug CE-129, Tr2SBit.cpp:80-81: Carbon shifts the FT_Face
   * underline_position/underline_thickness by 6 as if they were 26.6 pixels,
   * but they are font units, so its underline offset and thickness do not
   * scale with the font size. Fixed: the
   * underline is estimated from the pixel size, which scales.
   *
   * @adapted browsers expose no underline metrics; use the same pixel-size
   *   estimate as Tr2FontMeasurer, instead of claiming FreeType equivalence.
   * @param {ArrayBuffer|ArrayBufferView} buffer Destination RGBA bytes.
   * @param {number} width Destination width in pixels.
   * @param {number} height Destination height in pixels.
   * @param {number} pitch Destination row pitch in bytes.
   * @param {number} x Pen x.
   * @param {number} y Pen y, bottom-origin.
   * @param {number} color Packed colour.
   * @param {number} extraSpace Extra underline length after the advance.
   * @returns {void}
   */
  ToBufferWithUnderline(buffer, width, height, pitch, x, y, color, extraSpace)
  {
    this.ToBuffer(buffer, width, height, pitch, x, y, color);
    const underlineWidth = Math.max(0, this.sbit.xadvance + extraSpace);
    const thickness = Math.max(1, Math.round(this.fontSize / 14));
    const position = -Math.max(1, Math.round(this.fontSize / 10));
    const bytes = new Uint8Array(buffer.buffer ?? buffer, buffer.byteOffset ?? 0, buffer.byteLength); // alloc: byte view of caller-owned bitmap storage; does not copy pixels
    Tr2SBitWrapper.underline_To_RGBABuffer(bytes, width, height, pitch, x, y + position, underlineWidth, thickness, color);
  }

}
