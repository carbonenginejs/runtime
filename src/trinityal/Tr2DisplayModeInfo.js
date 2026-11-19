// Source: trinity/trinityal/Tr2AdapterStructures.h
import { meta } from "#schema";

/**
 * Native display-mode value shape. Carbon declares no initializers
 * (`Tr2AdapterStructures.h:17-26`), so every field takes its type's neutral value.
 * This is a plain AL record with storage metadata and no Blue query interfaces.
 *
 * @carbon
 */
export class Tr2DisplayModeInfo
{
  /**
   * Horizontal display-mode resolution in pixels (native uint32_t). Carbon leaves it unset.
   * @type {number}
   * @carbon
   */
  width = 0;
  /**
   * Vertical display-mode resolution in pixels (native uint32_t). Carbon leaves it unset.
   * @type {number}
   * @carbon
   */
  height = 0;
  /**
   * Numerator of the display refresh rate in hertz (native uint32_t). Carbon leaves it unset.
   * @type {number}
   * @carbon
   */
  refreshRateNumerator = 0;
  /**
   * Denominator of the display refresh rate in hertz (native uint32_t). Carbon leaves it unset.
   * @type {number}
   * @carbon
   */
  refreshRateDenominator = 0;
  /**
   * Pixel format of the display mode (native Tr2RenderContextEnum::PixelFormat). Carbon leaves it unset.
   * @type {number}
   * @carbon
   */
  format = 0;
  /**
   * Progressive or interlaced scanline order (native Tr2RenderContextEnum::ScanlineOrdering). Carbon leaves it unset.
   * @type {number}
   * @carbon
   */
  scanlineOrdering = 0;
  /**
   * Display-mode scaling policy (native Tr2RenderContextEnum::DisplayScaling). Carbon leaves it unset.
   * @type {number}
   * @carbon
   */
  scaling = 0;
}

meta.define("Tr2DisplayModeInfo")(Tr2DisplayModeInfo);
