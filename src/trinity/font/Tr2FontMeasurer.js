import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Font/Tr2FontMeasurer.h
// Source: trinity/trinity/Font/Tr2FontMeasurer.cpp
// Browser-font adaptation: fallback families and underline metrics are browser-specific.
import { TR2_FONT_FALLBACK } from "./Tr2FontManager.js";
import { trinity } from "../CjsTrinity.js";
import { Tr2SBitWrapper } from "./Tr2SBitWrapper.js";
import { GetBytesPerPixel } from "#consts/render-context";
import { Tr2TextureSubresource, Failed } from "#trinityal";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../core/context/Tr2RenderContext.js";
import { Tr2Sprite2dD3DVertex } from "../sprite2d/Tr2Sprite2dD3DVertex.js";
import { Tr2SpriteObjectEffect } from "../generated/sprite2d/enums.js";
import { type } from "#schema";
import { TelemetryZone } from "../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../global/statistics/trinityTelemetryCategory.js";

/** Accumulates cursor position, vertical metrics, spacing, limits, and decoration bounds while measuring laid-out text. */
@be.define({
  name: "Tr2FontMeasurer",
  // Tr2FontMeasurer.h:28: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  members: [
    // Carbon's order (Tr2FontMeasurer_Blue.cpp:15-163). Carbon maps letterSpace twice (:27-31, :89-93), so it has two
    // rows on one member.
    [ be.ATTR, "cursorX", be.READWRITE ],
    [ be.ATTR, "cursorY", be.READWRITE ],
    [ be.ATTR, "letterSpace", be.READWRITE ],
    [ be.ATTR, "ascender", be.READWRITE ],
    [ be.ATTR, "asc", be.READWRITE, "ascender" ],
    [ be.ATTR, "descender", be.READWRITE ],
    [ be.ATTR, "des", be.READWRITE, "descender" ],
    [ be.ATTR, "limit", be.READWRITE ],
    [ be.PROP, "color" ],
    [ be.ATTR, "underline", be.READWRITE ],
    [ be.PROP, "font" ],
    [ be.PROP, "fontSize" ],
    [ be.ATTR, "letterSpace", be.READWRITE ],
    [ be.PROP, "fadeLeftStart" ],
    [ be.PROP, "fadeLeftEnd" ],
    [ be.PROP, "fadeRightStart" ],
    [ be.PROP, "fadeRightEnd" ],
    [ be.PROP, "fadeTopStart" ],
    [ be.PROP, "fadeTopEnd" ],
    [ be.PROP, "fadeBottomStart" ],
    [ be.PROP, "fadeBottomEnd" ],
    [ be.METHOD, "AddText", be.WRAP ],
    [ be.METHOD, "CommitText", be.WRAP ],
    [ be.METHOD, "CancelLastText", be.WRAP ],
    [ be.METHOD, "HasCommittedText", be.WRAP ],
    [ be.METHOD, "HasUncommittedText", be.WRAP ],
    [ be.METHOD, "Reset", be.WRAP ],
    [ be.METHOD, "DrawToAtlasTexture", be.WRAP ],
    [ be.METHOD, "DrawToTexture", be.WRAP ],
    [ be.METHOD, "DrawToHostBitmap", be.WRAP ],
    [ be.METHOD, "GetIndexAtPos", be.WRAP ],
    [ be.METHOD, "GetWidthAtIndex", be.WRAP ]
  ]
})
export class Tr2FontMeasurer extends IRoot
{
  /**
   * Carbon: ~Tr2FontMeasurer (trinity/trinity/Font/Tr2FontMeasurer.cpp:115-118,127-166): Reset.
   * @adapted Listener-set clearing replaces implicit member destruction (Tr2FontMeasurer.h:185), after Reset sends the final change notification.
   * @returns {void}
   */
  _Destructor()
  {
    this.Reset();
    this._changeListeners.clear();
  }



  /** m_ascender (int) [READWRITE] */
  @type.int32
  ascender = 0;

  /** m_cursorX (int) [READWRITE] */
  @type.int32
  cursorX = 0;

  /** m_cursorY (int) [READWRITE] */
  @type.int32
  cursorY = 0;

  /** m_descender (int) [READWRITE] */
  @type.int32
  descender = 0;

  /** m_letterSpace (int) [READWRITE] */
  @type.int32
  letterSpace = 1;

  /** m_limit (int) [READWRITE] */
  @type.int32
  limit = 0;

  /** m_underline (bool) [READWRITE] */
  @type.boolean
  underline = false;

  /** @carbon */
  _renderData = [];
  /** @carbon */
  _committedRenderData = [];
  /** @carbon */
  _changeListeners = new Set();
  /** @carbon */
  _font = "";
  /** @carbon */
  _fontSize = 12;
  /** @carbon */
  _color = 0xffffffff;
  /** @carbon */
  _currentAscender = 0;
  /** @carbon */
  _currentDescender = 0;

  /**
   * m_currentFace: the face AddText resolved and read metrics for; 0 until
   * then, and again after SetFont, SetFontSize or Reset (Tr2FontMeasurer.cpp:
   * 137, 714, 731), so the next AddText resolves it afresh.
   *
   * @type {number}
   * @carbon
   */
  _currentFace = 0;

  /**
   * CSS font family used by the browser backend.
   *
   * @returns {string} The family name.
   */
  @type.string
  get font()
  {
    return this.GetFont();
  }
  /**
   * Selects the font family for subsequent text.
   *
   * @param {string} value The family name.
   */
  set font(value)
  {
    this.SetFont(value);
  }

  /**
   * Requested pixel size.
   *
   * @returns {number} The size in pixels.
   */
  @type.int32
  get fontSize()
  {
    return this.GetFontSize();
  }
  /**
   * Sets the pixel size for subsequent text.
   *
   * @param {number} value The size in pixels.
   */
  set fontSize(value)
  {
    this.SetFontSize(value);
  }

  /**
   * Packed ARGB color for subsequently added text, as Carbon's `Color(uint32)`
   * reads it: alpha in bits 24-31, red 16-23, green 8-15, blue 0-7
   * (math/include/Color_inline.h:15-21).
   *
   * @returns {number} The packed color, as a signed 32-bit integer.
   */
  @type.int32
  get color()
  {
    return this._GetColor();
  }
  /**
   * Sets the packed color for subsequent text.
   *
   * @param {number} value The packed ARGB color.
   */
  set color(value)
  {
    this._SetColor(value);
  }

  /**
   * Selects the CSS family for subsequently added text. A new family clears the current face and its ascender and
   * descender, so the next AddText resolves them again.
   *
   * @adapted no FreeType face handle: m_currentFtFace has no counterpart to clear.
   * @param {string} value The family name.
   * @carbon
   */
  SetFont(value)
  {
    if (value === this._font) return;
    this._font = value;
    this._currentFace = 0;
    this._currentAscender = this._currentDescender = 0;
  }

  /**
   * Returns the selected CSS family.
   *
   * @implemented
   * @returns {string} The family name.
   * @carbon
   */
  GetFont()
  {
    return this._font;
  }

  /**
   * Selects the pixel size for subsequently added text. A new size clears the current face and its ascender and
   * descender, so the next AddText resolves them again.
   *
   * @implemented
   * @param {number} value The size in pixels.
   * @carbon
   */
  SetFontSize(value)
  {
    if (value === this._fontSize) return;
    this._fontSize = value;
    this._currentFace = 0;
    this._currentAscender = this._currentDescender = 0;
  }

  /**
   * Returns the selected pixel size.
   *
   * @implemented
   * @returns {number} The size in pixels.
   * @carbon
   */
  GetFontSize()
  {
    return this._fontSize;
  }

  /**
   * Carbon `GetColor` (protected, Tr2FontMeasurer.h:142): the native signed packed color.
   *
   * @implemented
   * @returns {number} The packed color, as a signed 32-bit integer.
   * @carbon
   */
  _GetColor()
  {
    return this._color | 0;
  }

  /**
   * Carbon `SetColor` (protected, Tr2FontMeasurer.h:143): the packed color for subsequently added segments.
   *
   * @implemented
   * @param {number} value The packed ARGB color, stored unsigned.
   * @carbon
   */
  _SetColor(value)
  {
    this._color = value >>> 0;
  }

  /**
   * m_fallbackFace: face ID of TR2_FONT_FALLBACK, looked up on the first
   * missing character (Tr2FontMeasurer.cpp:290-308). 0 until then.
   *
   * @type {number}
   * @carbon
   */
  _fallbackFace = 0;

  /**
   * m_imgTypeFallback.width/height: the pixel size fallback glyphs are looked
   * up at, set with `_fallbackFace` and never again.
   *
   * Carbon quirk CE-167, Tr2FontMeasurer.cpp:290-308: the size is taken when
   * the fallback face is first set up, and neither SetFontSize nor Reset
   * clears `m_fallbackFace`, so fallback glyphs keep the size in effect at
   * the measurer's first fallback. Reproduced.
   *
   * @type {number}
   */
  _fallbackFontSize = 0;

  /**
   * Carbon `AddText` (Tr2FontMeasurer.cpp:168-375): adds a cancellable segment
   * using native advance, spacing and limit rules. No font selects
   * TR2_FONT_FALLBACK (cpp:174-181). Per character: the current face, then
   * TR2_FONT_FALLBACK (cpp:287-321), then the fallback's U+25A1 white box
   * (cpp:323-338), else stop (cpp:340-344). Native AddText applies no kerning.
   *
   * A face that does not work (Tr2FontManager.LookupFace) is replaced by
   * TR2_FONT_FALLBACK, and when that does not work either nothing is added
   * (cpp:183-205); metrics are read when the face is resolved. A glyph lookup
   * that fails (a size of 0 or less, say) counts as no glyph, as Carbon's
   * FTC_SBitCache_Lookup error does.
   *
   * Carbon bug CE-129, Tr2FontMeasurer.cpp:243-244: Carbon shifts the face's
   * font-unit underline metrics by 6 as if they were 26.6 pixels, so its
   * underline does not scale with size. Fixed:
   * the size-scaled estimate is used.
   *
   * @adapted JS Unicode code points replace native wchar_t units. A face
   *   parsed from font bytes reports a missing character as glyph 0, so the
   *   per-character fallback runs as Carbon's does. A CSS face reports no
   *   missing glyphs: within it every character has a glyph, and the browser
   *   itself falls back per glyph through the CSS family list
   *   (Tr2FontManager._SetFont). Underline thickness and offset use pixel-size
   *   estimates, as browser fonts expose no underline metrics.
   * @param {string} text Text to add.
   * @returns {number} Number of characters added.
   */
  AddText(text)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2FontMeasurer::AddText");
    try
    {
      // Carbon's font manager exists from InitializeTrinity on (trinity.cpp:290).
      if (trinity.fontManager === null) throw new Error("Tr2FontMeasurer.AddText: there is no font manager; call trinity.Initialize first.");
      // Resolve the face once per font and size, falling back when it does not work.
      let font = this._font || TR2_FONT_FALLBACK;
      while (!this._currentFace)
      {
        this._currentFace = trinity.fontManager.GetFaceID(font);

        if (trinity.fontManager.LookupFace(this._currentFace) === null)
        {
          if (font === TR2_FONT_FALLBACK)
          {
            console.error(`Tr2FontMeasurer.AddText: fallback font ${font} not found - check your installation`);
            this._currentFace = 0;
            return 0;
          }

          console.error(`Tr2FontMeasurer.AddText: font ${font} not found`);
          font = TR2_FONT_FALLBACK;
          this._currentFace = 0;
          continue;
        }

        const metrics = trinity.fontManager.LookupMetricsFromScript(this._currentFace, this._fontSize, this._fontSize);
        if (metrics[0] > this.ascender) this.ascender = metrics[0];
        this._currentAscender = metrics[0];
        if (metrics[1] < this.descender) this.descender = metrics[1];
        this._currentDescender = metrics[1];
      }
      const face = this._currentFace;

      const segment = { prevCursorX: this.cursorX, bitmaps: [], color: this._color, underline: this.underline,
        underlinePosition: -Math.max(1, Math.round(this._fontSize / 10)), underlineThickness: Math.max(1, Math.round(this._fontSize / 14)) };
      this._renderData.push(segment);

      for (const character of text)
      {
        const code = character.codePointAt(0);
        if (code === 0) break;

        // Carbon tests `if( glyphIndex )` on FTC_CMapCache_Lookup, which returns 0
        // for a missing glyph; LookupGlyphIndex adds -1 for an unusable face.
        let bitmap = null;
        let glyphIndex = trinity.fontManager.LookupGlyphIndex(face, code);
        if (glyphIndex > 0) bitmap = this._LookupSBit(face, this._fontSize, glyphIndex);

        if (!bitmap)
        {
          // Set up the fallback once, for the measurer's lifetime (CE-167).
          if (!this._fallbackFace)
          {
            this._fallbackFace = trinity.fontManager.GetFaceID(TR2_FONT_FALLBACK);
            if (trinity.fontManager.LookupFace(this._fallbackFace) === null)
            {
              console.error(`Tr2FontMeasurer.AddText: fallback font ${TR2_FONT_FALLBACK} not found - check your installation`);
              break;
            }
            this._fallbackFontSize = this._fontSize;
          }

          glyphIndex = trinity.fontManager.LookupGlyphIndex(this._fallbackFace, code);
          if (glyphIndex > 0) bitmap = this._LookupSBit(this._fallbackFace, this._fallbackFontSize, glyphIndex);
        }

        if (!bitmap)
        {
          glyphIndex = trinity.fontManager.LookupGlyphIndex(this._fallbackFace, 0x25a1);
          if (glyphIndex > 0) bitmap = this._LookupSBit(this._fallbackFace, this._fallbackFontSize, glyphIndex);
        }

        if (!bitmap) break;

        const next = this.cursorX + bitmap.GetXAdvance() + this.letterSpace;
        if (this.limit && next > this.limit) break;
        bitmap.x = this.cursorX; bitmap.y = this.cursorY;
        segment.bitmaps.push(bitmap);
        this.cursorX = next;
      }

      return segment.bitmaps.length;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * One glyph's sbit, or null when the lookup fails: Carbon's AddText treats
   * an FTC_SBitCache_Lookup error as no glyph (Tr2FontMeasurer.cpp:279-284).
   *
   * @implemented
   * @param {number} face Face ID.
   * @param {number} size Pixel size.
   * @param {number} glyphIndex Glyph index.
   * @returns {import("./Tr2SBitWrapper.js").Tr2SBitWrapper|null} The sbit, or null.
   */
  _LookupSBit(face, size, glyphIndex)
  {
    try
    {
      return trinity.fontManager.LookupSBit(face, size, size, glyphIndex);
    }
    catch (error)
    {
      if (error instanceof RangeError && error.message === "FTC_SBitCache_Lookup failed") return null;
      throw error;
    }
  }

  /**
   * Commits pending segments with a placement offset and notifies text sprites. Each committed segment takes the
   * line's ascender and descender; the line metrics then reset to the current font's.
   *
   * @implemented
   * @param {number} shiftX Added to the x of each pending glyph.
   * @param {number} shiftY Added to the y of each pending glyph.
   */
  CommitText(shiftX, shiftY)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2FontMeasurer::CommitText");
    for (let i = 0; i < this._renderData.length; i++)
    {
      const segment = this._renderData[i];
      for (let j = 0; j < segment.bitmaps.length; j++)
      {
        const bitmap = segment.bitmaps[j];
        bitmap.x += shiftX; bitmap.y += shiftY;
      }
      segment.ascender = this.ascender; segment.descender = this.descender;
      this._committedRenderData.push(segment);
    }
    this._renderData.length = 0;
    this.ascender = this._currentAscender; this.descender = this._currentDescender;
    this._NotifyListenersOfChange();
    TelemetryZone.end(zone);
  }

  /**
   * Cancels only the latest uncommitted segment and restores its starting cursor.
   *
   * @implemented
   */
  CancelLastText()
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2FontMeasurer::CancelLastText");
    const segment = this._renderData.pop();
    if (segment) this.cursorX = segment.prevCursorX;
    TelemetryZone.end(zone);
  }

  /**
   * Returns whether committed segments exist, including empty segments.
   *
   * @implemented
   * @returns {boolean} True when at least one segment is committed.
   */
  HasCommittedText()
  {
    return this._committedRenderData.length !== 0;
  }

  /**
   * Returns whether pending segments exist.
   *
   * @implemented
   * @returns {boolean} True when at least one segment is added and not committed.
   */
  HasUncommittedText()
  {
    return this._renderData.length !== 0;
  }

  /**
   * Clears segments and cursor/metric state, retaining font settings.
   *
   * @implemented
   */
  Reset()
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2FontMeasurer::Reset");
    this.ClearSprites();
    this.cursorX = this.cursorY = this.ascender = this.descender = 0;
    this._currentFace = 0;
    this._renderData.length = this._committedRenderData.length = 0;
    this._NotifyListenersOfChange();
    TelemetryZone.end(zone);
  }

  /**
   * Native single-line index lookup, including its behavior in spacing gaps.
   *
   * @implemented
   * @param {number} x The horizontal position.
   * @returns {number} The index of the first committed glyph whose span from its x to its x plus its advance holds
   *   x; 0 for a negative x; the committed glyph count when no glyph holds it.
   */
  GetIndexAtPos(x)
  {
    if (x < 0) return 0;
    let index = 0;
    for (let i = 0; i < this._committedRenderData.length; i++)
    {
      const segment = this._committedRenderData[i];
      for (let j = 0; j < segment.bitmaps.length; j++)
      {
        const bitmap = segment.bitmaps[j];
        if (x >= bitmap.x && x <= bitmap.x + bitmap.GetXAdvance()) return index;
        index++;
      }
    }
    return index;
  }

  /**
   * Native width lookup sums advances, deliberately excluding letter spacing.
   *
   * @implemented
   * @param {number} index The glyph index.
   * @returns {number} The summed advances of the committed glyphs before the index, or of all of them when the
   *   index is past the end.
   */
  GetWidthAtIndex(index)
  {
    let current = 0, width = 0;
    for (let i = 0; i < this._committedRenderData.length; i++)
    {
      const segment = this._committedRenderData[i];
      for (let j = 0; j < segment.bitmaps.length; j++)
      {
        const bitmap = segment.bitmaps[j];
        if (current === index) return width;
        width += bitmap.GetXAdvance(); current++;
      }
    }
    return width;
  }

  /**
   * Returns the native pre-preparation sprite vertex budget.
   *
   * @implemented
   * @returns {number} The prepared vertex count, or before PrepareSprites four vertices per committed glyph and
   *   per underlined segment.
   * @carbon
   */
  GetVertexCount()
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2FontMeasurer::GetVertexCount");
    try
    {
      if (this._vertices) return this._vertices.length;
      let count = 0;
      for (let i = 0; i < this._committedRenderData.length; i++)
      {
        const segment = this._committedRenderData[i];
        count += segment.bitmaps.length + (segment.underline ? 1 : 0);
      }
      return count * 4;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Registers a text-sprite invalidation listener.
   *
   * @implemented
   * @param {object} target The listener; its FontMeasurerChanged is called with this measurer on each change.
   * @carbon
   */
  RegisterForChangeNotification(target)
  {
    this._changeListeners.add(target);
  }

  /**
   * Removes a text-sprite invalidation listener.
   *
   * @implemented
   * @param {object} target The listener to remove.
   * @carbon
   */
  UnregisterForChangeNotification(target)
  {
    this._changeListeners.delete(target);
  }

  /**
   * Notifies each native font-measurer target.
   *
   * @implemented
   * @carbon
   */
  _NotifyListenersOfChange()
  {
    for (const target of this._changeListeners) target.FontMeasurerChanged(this);
  }

  /**
   * Renders committed browser coverage with native top-down overwrite semantics.
   *
   * @adapted writable byte views replace raw pointers; only grayscale browser sbits exist.
   * @param {number} width The destination width in pixels.
   * @param {number} height The destination height in pixels.
   * @param {ArrayBuffer|ArrayBufferView} buffer The destination pixels, four bytes each; cleared first.
   * @param {number} pitch The destination row length in bytes.
   * @carbon
   */
  _DrawToBuffer(width, height, buffer, pitch)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2FontMeasurer::DrawToBuffer");
    trinity.fontManager.ClearBuffer(buffer, width, height, pitch);
    const bytes = new Uint8Array(buffer.buffer ?? buffer, buffer.byteOffset ?? 0, buffer.byteLength); // alloc: byte view of caller-owned bitmap storage; does not copy pixels
    const output = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (let i = 0; i < this._committedRenderData.length; i++)
    {
      const segment = this._committedRenderData[i];
      for (let j = 0; j < segment.bitmaps.length; j++)
      {
        const bitmap = segment.bitmaps[j];
        const glyph = bitmap.sbit, left = bitmap.x + glyph.left, top = bitmap.y - glyph.top;
        for (let y = Math.max(0, -top); y < Math.min(glyph.height, height - top); y++)
        {
          for (let x = Math.max(0, -left); x < Math.min(glyph.width, width - left); x++)
          {
            const coverage = glyph.buffer[y * glyph.pitch + x];
            if (!coverage) continue;
            const alpha = (coverage * ((segment.color >>> 24) + 1)) >> 8;
            output.setUint32((top + y) * pitch + (left + x) * 4, ((segment.color & 0xffffff) | (alpha << 24)) >>> 0, true);
          }
        }
      }

      // A segment's underlines go on after all its glyphs, as Carbon draws them.
      if (!segment.underline) continue;
      for (let k = 0; k < segment.bitmaps.length; k++)
      {
        const bitmap = segment.bitmaps[k];
        Tr2SBitWrapper.underline_To_RGBABuffer(bytes, width, height, pitch, bitmap.x, height - bitmap.y + segment.underlinePosition,
          bitmap.sbit.xadvance, segment.underlineThickness, segment.color);
      }
    }
    TelemetryZone.end(zone);
  }

  /**
   * Renders committed text into a valid four-byte host bitmap.
   *
   * @implemented
   * @param {object} bitmap The Tr2HostBitmap; nothing is drawn when it is missing, invalid or not four bytes per
   *   pixel.
   */
  DrawToHostBitmap(bitmap)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2FontMeasurer::DrawToHostBitmap");
    try
    {
      if (!bitmap || !bitmap.IsValid() || GetBytesPerPixel(bitmap.GetFormat()) !== 4) return;
      this._DrawToBuffer(bitmap.GetWidth(), bitmap.GetHeight(), bitmap.GetRawData(), bitmap.GetPitch());
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Writes to a mapped texture and always releases the mapping.
   *
   * @adapted no out-parameters or scope guards: MapForWriting returns a mapping record, and finally unmaps. A failed
   *   map returns without CR_RETURN's error report.
   * @param {object} resource The TriTextureRes; nothing is drawn when it is missing or its texture is invalid or not
   *   four bytes per pixel.
   */
  DrawToTexture(resource)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2FontMeasurer::DrawToTexture");
    try
    {
      if (!resource) return;
      const texture = resource.GetTexture();
      if (!texture || !texture.IsValid() || GetBytesPerPixel(texture.GetFormat()) !== 4) return;
      const context = Tr2RenderContext_GetMainThreadRenderContext();
      const mapping = texture.MapForWriting(Tr2TextureSubresource.create__MipLevel(0), context);
      if (Failed(mapping.result)) return;
      try { this._DrawToBuffer(resource.GetWidth(), resource.GetHeight(), mapping.data, mapping.pitch); }
      finally { texture.UnmapForWriting(context); }
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Draws through the native atlas lock contract, expressed as a JS result record.
   *
   * @adapted no out-parameters: LockBuffer returns a mapping record.
   * @param {object} texture The Tr2AtlasTexture; nothing is drawn when it is missing or cannot be locked.
   */
  DrawToAtlasTexture(texture)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2FontMeasurer::DrawToAtlasTexture");
    try
    {
      if (!texture) return;
      const mapping = texture.LockBuffer();
      if (!mapping) return;
      this._DrawToBuffer(texture.GetWidth(), texture.GetHeight(), mapping.data, mapping.pitch);
      texture.UnlockBuffer();
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /** @carbon */
  _fadeLeftStart = -3.4028234663852886e38;

  /**
   * Native text fade boundary.
   *
   * @returns {number} The left fade start, a horizontal position.
   */
  @type.float32
  get fadeLeftStart()
  {
    return this.GetFadeLeftStart();
  }
  /**
   * Sets the left fade start and invalidates committed text.
   *
   * @param {number} value The left fade start, a horizontal position.
   */
  set fadeLeftStart(value)
  {
    this.SetFadeLeftStart(value);
  }

  /**
   * Reads the fade boundary.
   *
   * @implemented
   * @returns {number} The left fade start.
   * @carbon
   */
  GetFadeLeftStart()
  {
    return this._fadeLeftStart;
  }

  /**
   * Changes the fade boundary and invalidates text sprites.
   *
   * @implemented
   * @param {number} value The left fade start.
   * @carbon
   */
  SetFadeLeftStart(value)
  {
    this._fadeLeftStart = value;
    this._NotifyListenersOfChange();
  }

  /** @carbon */
  _fadeLeftEnd = -3.4028234663852886e38;

  /**
   * Native text fade boundary.
   *
   * @returns {number} The left fade end, a horizontal position.
   */
  @type.float32
  get fadeLeftEnd()
  {
    return this.GetFadeLeftEnd();
  }
  /**
   * Sets the left fade end and invalidates committed text.
   *
   * @param {number} value The left fade end, a horizontal position.
   */
  set fadeLeftEnd(value)
  {
    this.SetFadeLeftEnd(value);
  }

  /**
   * Reads the fade boundary.
   *
   * @implemented
   * @returns {number} The left fade end.
   * @carbon
   */
  GetFadeLeftEnd()
  {
    return this._fadeLeftEnd;
  }

  /**
   * Changes the fade boundary and invalidates text sprites.
   *
   * @implemented
   * @param {number} value The left fade end.
   * @carbon
   */
  SetFadeLeftEnd(value)
  {
    this._fadeLeftEnd = value;
    this._NotifyListenersOfChange();
  }

  /** @carbon */
  _fadeRightStart = 3.4028234663852886e38;

  /**
   * Native text fade boundary.
   *
   * @returns {number} The right fade start, a horizontal position.
   */
  @type.float32
  get fadeRightStart()
  {
    return this.GetFadeRightStart();
  }
  /**
   * Sets the right fade start and invalidates committed text.
   *
   * @param {number} value The right fade start, a horizontal position.
   */
  set fadeRightStart(value)
  {
    this.SetFadeRightStart(value);
  }

  /**
   * Reads the fade boundary.
   *
   * @implemented
   * @returns {number} The right fade start.
   * @carbon
   */
  GetFadeRightStart()
  {
    return this._fadeRightStart;
  }

  /**
   * Changes the fade boundary and invalidates text sprites.
   *
   * @implemented
   * @param {number} value The right fade start.
   * @carbon
   */
  SetFadeRightStart(value)
  {
    this._fadeRightStart = value;
    this._NotifyListenersOfChange();
  }

  /** @carbon */
  _fadeRightEnd = 3.4028234663852886e38;

  /**
   * Native text fade boundary.
   *
   * @returns {number} The right fade end, a horizontal position.
   */
  @type.float32
  get fadeRightEnd()
  {
    return this.GetFadeRightEnd();
  }
  /**
   * Sets the right fade end and invalidates committed text.
   *
   * @param {number} value The right fade end, a horizontal position.
   */
  set fadeRightEnd(value)
  {
    this.SetFadeRightEnd(value);
  }

  /**
   * Reads the fade boundary.
   *
   * @implemented
   * @returns {number} The right fade end.
   * @carbon
   */
  GetFadeRightEnd()
  {
    return this._fadeRightEnd;
  }

  /**
   * Changes the fade boundary and invalidates text sprites.
   *
   * @implemented
   * @param {number} value The right fade end.
   * @carbon
   */
  SetFadeRightEnd(value)
  {
    this._fadeRightEnd = value;
    this._NotifyListenersOfChange();
  }

  /** @carbon */
  _fadeTopStart = -3.4028234663852886e38;

  /**
   * Native text fade boundary.
   *
   * @returns {number} The top fade start, a vertical position.
   */
  @type.float32
  get fadeTopStart()
  {
    return this.GetFadeTopStart();
  }
  /**
   * Sets the top fade start and invalidates committed text.
   *
   * @param {number} value The top fade start, a vertical position.
   */
  set fadeTopStart(value)
  {
    this.SetFadeTopStart(value);
  }

  /**
   * Reads the fade boundary.
   *
   * @implemented
   * @returns {number} The top fade start.
   * @carbon
   */
  GetFadeTopStart()
  {
    return this._fadeTopStart;
  }

  /**
   * Changes the fade boundary and invalidates text sprites.
   *
   * @implemented
   * @param {number} value The top fade start.
   * @carbon
   */
  SetFadeTopStart(value)
  {
    this._fadeTopStart = value;
    this._NotifyListenersOfChange();
  }

  /** @carbon */
  _fadeTopEnd = -3.4028234663852886e38;

  /**
   * Native text fade boundary.
   *
   * @returns {number} The top fade end, a vertical position.
   */
  @type.float32
  get fadeTopEnd()
  {
    return this.GetFadeTopEnd();
  }
  /**
   * Sets the top fade end and invalidates committed text.
   *
   * @param {number} value The top fade end, a vertical position.
   */
  set fadeTopEnd(value)
  {
    this.SetFadeTopEnd(value);
  }

  /**
   * Reads the fade boundary.
   *
   * @implemented
   * @returns {number} The top fade end.
   * @carbon
   */
  GetFadeTopEnd()
  {
    return this._fadeTopEnd;
  }

  /**
   * Changes the fade boundary and invalidates text sprites.
   *
   * @implemented
   * @param {number} value The top fade end.
   * @carbon
   */
  SetFadeTopEnd(value)
  {
    this._fadeTopEnd = value;
    this._NotifyListenersOfChange();
  }

  /** @carbon */
  _fadeBottomStart = 3.4028234663852886e38;

  /**
   * Native text fade boundary.
   *
   * @returns {number} The bottom fade start, a vertical position.
   */
  @type.float32
  get fadeBottomStart()
  {
    return this.GetFadeBottomStart();
  }
  /**
   * Sets the bottom fade start and invalidates committed text.
   *
   * @param {number} value The bottom fade start, a vertical position.
   */
  set fadeBottomStart(value)
  {
    this.SetFadeBottomStart(value);
  }

  /**
   * Reads the fade boundary.
   *
   * @implemented
   * @returns {number} The bottom fade start.
   * @carbon
   */
  GetFadeBottomStart()
  {
    return this._fadeBottomStart;
  }

  /**
   * Changes the fade boundary and invalidates text sprites.
   *
   * @implemented
   * @param {number} value The bottom fade start.
   * @carbon
   */
  SetFadeBottomStart(value)
  {
    this._fadeBottomStart = value;
    this._NotifyListenersOfChange();
  }

  /** @carbon */
  _fadeBottomEnd = 3.4028234663852886e38;

  /**
   * Native text fade boundary.
   *
   * @returns {number} The bottom fade end, a vertical position.
   */
  @type.float32
  get fadeBottomEnd()
  {
    return this.GetFadeBottomEnd();
  }
  /**
   * Sets the bottom fade end and invalidates committed text.
   *
   * @param {number} value The bottom fade end, a vertical position.
   */
  set fadeBottomEnd(value)
  {
    this.SetFadeBottomEnd(value);
  }

  /**
   * Reads the fade boundary.
   *
   * @implemented
   * @returns {number} The bottom fade end.
   * @carbon
   */
  GetFadeBottomEnd()
  {
    return this._fadeBottomEnd;
  }

  /**
   * Changes the fade boundary and invalidates text sprites.
   *
   * @implemented
   * @param {number} value The bottom fade end.
   * @carbon
   */
  SetFadeBottomEnd(value)
  {
    this._fadeBottomEnd = value;
    this._NotifyListenersOfChange();
  }

  /**
   * Computes native horizontal edge fading, including the left-start exception.
   *
   * @implemented
   * @param {number} x The horizontal position.
   * @returns {number} The alpha factor, 0 to 1.
   * @carbon
   */
  _CalcAlphaForHorizontal(x)
  {
    if (this._fadeLeftStart > 0 && x < this._fadeLeftStart) return 0;
    if (x > this._fadeRightEnd) return 0;
    if (x >= this._fadeLeftEnd && x <= this._fadeRightStart) return 1;
    if (x >= this._fadeLeftStart && x <= this._fadeLeftEnd) return (x - this._fadeLeftStart) / (this._fadeLeftEnd - this._fadeLeftStart);
    if (x >= this._fadeRightStart && x <= this._fadeRightEnd) return 1 - (x - this._fadeRightStart) / (this._fadeRightEnd - this._fadeRightStart);
    return 1;
  }

  /**
   * Computes native vertical edge fading.
   *
   * @implemented
   * @param {number} y The vertical position.
   * @returns {number} The alpha factor, 0 to 1.
   * @carbon
   */
  _CalcAlphaForVertical(y)
  {
    if (y < this._fadeTopStart || y > this._fadeBottomEnd) return 0;
    if (y >= this._fadeTopEnd && y <= this._fadeBottomStart) return 1;
    if (y >= this._fadeTopStart && y <= this._fadeTopEnd) return (y - this._fadeTopStart) / (this._fadeTopEnd - this._fadeTopStart);
    if (y >= this._fadeBottomStart && y <= this._fadeBottomEnd) return 1 - (y - this._fadeBottomStart) / (this._fadeBottomEnd - this._fadeBottomStart);
    return 1;
  }

  /** @carbon */
  _vertices = null;
  /** @carbon */
  _indices = null;
  /** @carbon */
  _drawCalls = [];

  /**
   * Releases prepared geometry and each committed glyph's atlas reference.
   *
   * @implemented
   * @carbon
   */
  ClearSprites()
  {
    this._vertices = this._indices = null;
    this._drawCalls.length = 0;
    for (let i = 0; i < this._committedRenderData.length; i++)
    {
      const segment = this._committedRenderData[i];
      for (let j = 0; j < segment.bitmaps.length; j++)
      {
        const bitmap = segment.bitmaps[j];
        bitmap.atlasTexture = null;
      }
    }
  }

  /**
   * Builds Carbon's glyph quads, texture runs, shadow pass and segment underlines.
   *
   * @adapted arrays replace native pointer ranges; uninitialized unused attributes
   *   remain zero. Atlas identity still determines draw-call boundaries.
   * @param {object} renderer The Tr2Sprite2dScene; the body does not read it.
   * @param {vec2} translation Added to every quad's position.
   * @param {vec4} color The text pass color, multiplied channel-wise into each segment's color.
   * @param {number} sfx The text pass sprite effect (Tr2SpriteObjectEffect).
   * @param {number} blendMode The blend mode (Tr2SpriteObjectBlendMode), packed into each vertex with the target.
   * @param {number} target The sprite target (Tr2SpriteTarget), packed above the blend mode.
   * @param {number} glowBrightness Written into each vertex.
   * @param {boolean} dropShadow When true, a shadow pass is built before the text pass.
   * @param {vec2} shadowOffset The shadow pass offset.
   * @param {vec4} shadowColor The shadow pass color.
   * @param {number} shadowSfx The shadow pass sprite effect (Tr2SpriteObjectEffect).
   * @carbon
   */
  PrepareSprites(renderer, translation, color, sfx, blendMode, target, glowBrightness, dropShadow, shadowOffset, shadowColor, shadowSfx)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2FontMeasurer::PrepareSprites");
    this._vertices = [];
    this._indices = [];
    this._drawCalls.length = 0;
    let currentTexture = null, startSprite = 0, vertexIndex = 0;
    const finishRun = () =>
    {
      const spriteCount = this._vertices.length / 4 - startSprite;
      if (spriteCount) this._drawCalls.push({ startSprite, spriteCount, texture: currentTexture });
      startSprite += spriteCount;
      vertexIndex = 0;
    };
    const addQuad = (x, y, width, height, tint, effect, uv, opposite, alpha) =>
    {
      for (let corner = 0; corner < 4; corner++)
      {
        const right = corner === 1 || corner === 2, bottom = corner >= 2;
        const vertex = new Tr2Sprite2dD3DVertex();
        vertex.position.set([translation[0] + x + (right ? width : 0), translation[1] + y + (bottom ? height : 0), 0]);
        vertex.color.set(tint);
        if (alpha) vertex.color[3] *= alpha[right ? 1 : 0] * alpha[bottom ? 3 : 2];
        vertex.glowBrightness = glowBrightness;
        vertex.blendMode = blendMode | (target << 3);
        vertex.spriteEffect = effect;
        if (uv) vertex.texCoord[0].set([uv[right ? 2 : 0], uv[bottom ? 3 : 1]]);
        if (opposite) vertex.texCoord[1].set([opposite[right ? 0 : 2], opposite[bottom ? 1 : 3]]);
        this._vertices.push(vertex);
      }
      this._indices.push(vertexIndex, vertexIndex + 1, vertexIndex + 3, vertexIndex + 3, vertexIndex + 1, vertexIndex + 2);
      vertexIndex += 4;
    };
    const addSprites = (offset, passColor, effect) =>
    {
      for (let j = 0; j < this._committedRenderData.length; j++)
      {
        const segment = this._committedRenderData[j];
        // Carbon: Color finalColor( rd->color ), then channel-wise times the pass
        // colour (Tr2FontMeasurer.cpp:805-809). Color(uint32) is ARGB
        // (Color_inline.h:15-21), so r, g, b, a sit at bits 16, 8, 0 and 24.
        const tint = [16, 8, 0, 24].map((shift, i) => ((segment.color >>> shift) & 255) / 255 * passColor[i]);
        for (let k = 0; k < segment.bitmaps.length; k++)
        {
          const bitmap = segment.bitmaps[k];
          const glyph = bitmap.sbit;
          if (!glyph.width || !glyph.height) continue;
          const atlas = bitmap.atlasTexture ??= trinity.fontManager.GetAtlasTextureForSbit(glyph);
          let reciprocalWidth = 1, reciprocalHeight = 1;
          const window = [0, 0, 0, 0];
          if (atlas)
          {
            if (!currentTexture || currentTexture.GetTexture() !== atlas.GetTexture())
            {
              finishRun();
              currentTexture = atlas;
            }
            atlas.GetTextureWindow(window);
            reciprocalWidth = 1 / atlas.GetTextureWidth();
            reciprocalHeight = 1 / atlas.GetTextureHeight();
          }
          let x = bitmap.x + glyph.left + offset[0], y = bitmap.y - glyph.top + offset[1];
          let width = glyph.width, height = glyph.height + 1;
          const alpha = [this._CalcAlphaForHorizontal(x), this._CalcAlphaForHorizontal(x + width),
            this._CalcAlphaForVertical(y), this._CalcAlphaForVertical(y + height)];
          const original = [window[0], window[1], window[0] + window[2], window[1] + window[3]];
          const uv = original.slice();
          if (effect === Tr2SpriteObjectEffect.TR2_SFX_BLUR || effect === Tr2SpriteObjectEffect.TR2_SFX_GLOW)
          {
            x--; y--; width += 2; height += 2;
            uv[0] -= reciprocalWidth; uv[1] -= reciprocalHeight;
            uv[2] += reciprocalWidth; uv[3] += reciprocalHeight;
          }
          addQuad(x, y, width, height, tint, effect, uv, original, alpha);
        }
        if (segment.underline && segment.bitmaps.length)
        {
          const first = segment.bitmaps[0], last = segment.bitmaps.at(-1);
          const left = first.x + first.sbit.left;
          // Native TR2_SFX_FILL is the zero-texture effect (zero-valued alias).
          addQuad(left + offset[0], first.y - segment.underlinePosition + offset[1],
            last.x + last.sbit.xadvance - left, segment.underlineThickness, tint, 0);
        }
      }
    };
    if (dropShadow) addSprites(shadowOffset, shadowColor, shadowSfx);
    addSprites([0, 0], color, sfx);
    finishRun();
    TelemetryZone.end(zone);
  }

  /**
   * Carbon `SubmitSprites` (Tr2FontMeasurer.cpp:1045-1123): submits texture
   * runs within the scene's vertex limit, rebasing each batch.
   *
   * Carbon bug CE-130, Tr2FontMeasurer.cpp:1077: `vertexOffset` is declared
   * once outside the run loop and never reset, so when an earlier run was split
   * a later split run's indices are rebased by the earlier run's offset too
   * (AdjustIndicesIfNeeded, cpp:1342-1360) and wrap below zero: Carbon draws
   * scrambled glyphs there, which nothing can rely on. Fixed: each run is rebased on its own.
   *
   * @adapted array slices replace pointer ranges, and a renderer that cannot
   *   fit one quad throws instead of looping.
   * @param {object} renderer The Tr2Sprite2dScene.
   * @returns {void}
   * @carbon
   */
  SubmitSprites(renderer)
  {
    if (!this._indices || !this._indices.length) return;
    const limit = renderer.IsCapturing() ? 0xffffffff : Math.floor(renderer.GetMaxVertexCountPerDrawCall() / 4);
    if (limit < 1) throw new RangeError("Sprite renderer cannot fit one glyph quad.");
    for (let i = 0; i < this._drawCalls.length; i++)
    {
      const entry = this._drawCalls[i];
      renderer.SetTexture(0, entry.texture, 0);
      for (let offset = 0; offset < entry.spriteCount; offset += limit)
      {
        const count = Math.min(limit, entry.spriteCount - offset), start = entry.startSprite + offset;
        const indices = this._AdjustIndicesIfNeeded(start, count * 6, offset * 4);
        renderer.RenderTriangleVerts(this._vertices.slice(start * 4, (start + count) * 4), count * 4, indices, count * 6);
      }
    }
  }

  /**
   * Carbon `AdjustIndicesIfNeeded` (Tr2FontMeasurer.cpp:1342-1360): the
   * indices of a batch that starts at `startSprite`, rebased by
   * `vertexOffset` so they index the batch's own vertices; the batch at sprite
   * 0 uses the indices as they are.
   *
   * @adapted returns a new array, where Carbon writes into a caller-owned
   *   buffer or returns a pointer into `m_indices`.
   * @param {number} startSprite First sprite of the batch.
   * @param {number} indexCount Indices in the batch.
   * @param {number} vertexOffset Subtracted from each index.
   * @returns {number[]} The batch's indices.
   * @carbon
   */
  _AdjustIndicesIfNeeded(startSprite, indexCount, vertexOffset)
  {
    const indices = this._indices.slice(startSprite * 6, startSprite * 6 + indexCount);
    if (startSprite > 0) for (let i = 0; i < indices.length; i++) indices[i] -= vertexOffset;
    return indices;
  }
}
