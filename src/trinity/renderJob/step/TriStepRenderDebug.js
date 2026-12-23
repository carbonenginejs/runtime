// Source: trinity/trinity/RenderJob/TriStepRenderDebug.h
import { exposure as be } from "#be";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { TriRenderStep } from "./TriRenderStep.js";
import { IRenderCallback } from "../../core/IRenderCallback.js";
import { TriLineSet } from "../../core/line/TriLineSet.js";
import { vec3 } from "#math/vec3";

/**
 * A render step that accumulates debug lines, boxes and 2D/3D text for one frame and hands them to the render context to draw.
 *
 * No own teardown hook: Carbon's destructor (RenderJob/TriStepRenderDebug.cpp:34-44) frees m_data, drops its
 * line-set reference and deletes two TriDebugTextRenderers; here the line set is a GC reference and the step
 * makes neither the raw buffer nor the text renderers.
 */
@be.define({
  name: "TriStepRenderDebug",
  // TriStepRenderDebug.h:18-20: the C++ base list, in Carbon's order, less ITr2DebugRenderer (h:19), which is not
  // ported.
  inherit: [ TriRenderStep, IRenderCallback ],
  interfaces: [ TriRenderStep ],
  members: [
    [ be.ATTR, "autoClear", be.READWRITE ],
    [ be.METHOD, "Print2D", be.WRAP ],
    [ be.METHOD, "Print2Df", be.WRAP ],
    [ be.METHOD, "Print3D", be.WRAP ],
    [ be.METHOD, "DrawSphere", be.WRAP ],
    [ be.METHOD, "DrawBox", be.WRAP ],
    [ be.METHOD, "DrawCapsule", be.WRAP ],
    [ be.METHOD, "DrawCylinder", be.WRAP ],
    [ be.METHOD, "DrawCone", be.WRAP ],
    [ be.METHOD, "DrawLine", be.WRAP ],
    [ be.METHOD, "Clear", be.WRAP ]
  ],
  chainTo: TriRenderStep
})
export class TriStepRenderDebug extends TriRenderStep
{

  /** @carbon */
  @type.object.ref("TriLineSet")
  lineSet = new TriLineSet();

  /**
   * The 2D text queued this frame, which Carbon holds in its text renderer: `TriDebugTextRenderer::m_entries`, a
   * `TrackableStdList<TextEntry>` (TriDebugTextRenderer.h:51-60). Not a Blue list; the renderer is not ported.
   */
  @type.array({ kind: "rawStruct", className: "TriDebugTextRenderer::TextEntry" })
  text2d = [];

  /**
   * The 3D text queued this frame: Carbon's `m_projectedText`, a `TrackableStdList<ProjectedTextEntry>`
   * (TriStepRenderDebug.h:76-83). Not a Blue list.
   */
  @type.array({ kind: "rawStruct", className: "TriStepRenderDebug::ProjectedTextEntry" })
  text3d = [];

  /** m_autoClear (bool) [READWRITE] */
  @type.boolean
  autoClear = true;

  /**
   * Carbon method Clear (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   */
  Clear()
  {
    this.lineSet.Clear();
    this.text2d.length = 0;
    this.text3d.length = 0;
  }

  /**
   * Carbon method DrawBox (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   * @param {vec3} min The box's minimum corner.
   * @param {vec3} max The box's maximum corner.
   * @param {number} [color] The line colour as a packed 32-bit value.
   */
  DrawBox(min, max, color = 0xffffffff)
  {
    this.lineSet.AddBox(min, max, color);
  }

  /**
   * Carbon method DrawCapsule (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   * @param {vec3} start The centre of the capsule's start cap.
   * @param {vec3} end The centre of the capsule's end cap.
   * @param {number} radius The capsule's radius.
   * @param {number} segments The number of segments around each circle.
   * @param {number} [color] The line colour as a packed 32-bit value.
   */
  DrawCapsule(start, end, radius, segments, color = 0xffffffff)
  {
    this.lineSet.AddCylinder(start, end, radius, segments, color);
    this.lineSet.AddSphere(start, radius, segments, color);
    this.lineSet.AddSphere(end, radius, segments, color);
  }

  /**
   * Carbon method DrawCone (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   * @param {vec3} start The cone's start point.
   * @param {vec3} end The cone's end point.
   * @param {number} radius The cone's radius.
   * @param {number} segments The number of segments around the circle.
   * @param {number} [color] The line colour as a packed 32-bit value.
   */
  DrawCone(start, end, radius, segments, color = 0xffffffff)
  {
    this.lineSet.AddCone(start, end, radius, segments, color);
  }

  /**
   * Carbon method DrawCylinder (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   * @param {vec3} start The centre of the cylinder's start end.
   * @param {vec3} end The centre of the cylinder's other end.
   * @param {number} radius The cylinder's radius.
   * @param {number} segments The number of segments around each circle.
   * @param {number} [color] The line colour as a packed 32-bit value.
   */
  DrawCylinder(start, end, radius, segments, color = 0xffffffff)
  {
    this.lineSet.AddCylinder(start, end, radius, segments, color);
  }

  /**
   * Carbon method DrawLine -> PyDrawLine (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   * @param {vec3} from The line's start point.
   * @param {number} fromColor The colour at the start point, as a packed 32-bit value.
   * @param {vec3} to The line's end point.
   * @param {number} toColor The colour at the end point, as a packed 32-bit value.
   */
  DrawLine(from, fromColor, to, toColor)
  {
    this.lineSet.Add(from, fromColor, to, toColor);
  }

  /**
   * Carbon method DrawSphere (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   * @param {vec3} center The sphere's centre.
   * @param {number} radius The sphere's radius.
   * @param {number} segments The number of segments around each circle.
   * @param {number} [color] The line colour as a packed 32-bit value.
   */
  DrawSphere(center, radius, segments, color = 0xffffffff)
  {
    this.lineSet.AddSphere(center, radius, segments, color);
  }

  /**
   * Carbon method Print3D (MAP_METHOD_AND_WRAP).
   *
   * @adapted no varargs Printf: stores the entry itself, its message cut to 1023 characters as Carbon's 1024-character
   *   buffer cuts it; the message is not read as a format string, as JavaScript has no varargs list for its conversions
   *   to read (CE-431); the position is copied, the colour is coerced to a uint32 and the message to a string.
   * @param {vec3} position The world position the text is projected from.
   * @param {number} color The text colour as a packed 32-bit value.
   * @param {string} message The text.
   */
  Print3D(position, color, message)
  {
    // Bug (TriStepRenderDebug.cpp:171; Carbon known defect CE-431): the caller's text is vsnprintf_s's format string.
    this.text3d.push({ position: vec3.clone(position), color: Number(color) >>> 0, message: String(message).slice(0, 1023) });
  }

  /**
   * Carbon method Print2D (MAP_METHOD_AND_WRAP).
   *
   * @adapted not yet ported: the step's TriDebugTextRenderer, whose Vprintf formats and queues the text; records the
   *   text with Printf's 1024 by 512 rectangle as a width and a height and TRI_DFS_LEFT as format 0; the message is not
   *   read as a format string, as JavaScript has no varargs list for its conversions to read (CE-431); x and y are
   *   coerced to int32, the colour to a uint32 and the message to a string.
   * @param {number} x The text's left edge in pixels.
   * @param {number} y The text's top edge in pixels.
   * @param {number} color The text colour as a packed 32-bit value.
   * @param {string} message The text.
   */
  Print2D(x, y, color, message)
  {
    // Bug (TriStepRenderDebug.cpp:150, 217; Carbon known defect CE-431): the caller's text is Vprintf's format string.
    this.text2d.push({ x: Number(x) | 0, y: Number(y) | 0, width: 1024, height: 512, format: 0, color: Number(color) >>> 0, message: String(message) });
  }

  /**
   * Carbon method Print2Df (MAP_METHOD_AND_WRAP).
   *
   * @adapted not yet ported: the step's TriDebugTextRenderer; records what Carbon hands it, w and h as the rectangle's
   *   right and bottom, so the width and height recorded are w - x and h - y, and the colour as the format and the
   *   format as the colour (CE-430); the message is not read as a format string, as JavaScript has no varargs list for
   *   its conversions to read (CE-431); x, y, width and height are coerced to int32, the format and colour to uint32
   *   and the message to a string.
   * @param {number} x The text rectangle's left edge in pixels.
   * @param {number} y The text rectangle's top edge in pixels.
   * @param {number} width The text rectangle's width in pixels.
   * @param {number} height The text rectangle's height in pixels.
   * @param {number} format The text format flags.
   * @param {number} color The text colour as a packed 32-bit value.
   * @param {string} message The text.
   */
  Print2Df(x, y, width, height, format, color, message)
  {
    // Bug (TriStepRenderDebug.cpp:222-223; Carbon known defect CE-430): Tr2Rect is { left, top, right, bottom }, so w
    // and h become its right and bottom, and Printf( rect, format, color ) is called with the colour and the format
    // swapped.
    // Bug (TriStepRenderDebug.cpp:159; Carbon known defect CE-431): the caller's text is Vprintf's format string.
    const left = Number(x) | 0, top = Number(y) | 0;
    this.text2d.push({ x: left, y: top, width: (Number(width) | 0) - left, height: (Number(height) | 0) - top, format: Number(color) >>> 0, color: Number(format) >>> 0, message: String(message) });
  }

  /**
   * Draws the accumulated debug lines and text, then clears them for the next
   * frame. Not ported: Carbon draws through its debug resource helper and
   * fonts (TriStepRenderDebug.cpp:57-64).
   *
   * @notImplemented not yet ported: draws the point clouds, the line set and the projected and plain text, then clears under m_autoClear
   * @param {number} _realTime Real time in Blue ticks; unused.
   * @param {number} _simTime Simulation time in Blue ticks; unused.
   * @param {object} _renderContext The render context; unused.
   * @carbon
   */
  Execute(_realTime, _simTime, _renderContext)
  {
    throw new Error("TriStepRenderDebug.Execute is not ported yet; it needs the debug resource helper and fonts.");
  }


  /**
   * Declares the unported concrete Carbon override.
   *
   * Carbon: TriStepRenderDebug::SubmitGeometry (trinity/trinity/RenderJob/TriStepRenderDebug.cpp:46).
   *
   * @notImplemented The native point buffer and primitive-count submission path are not ported.
   * @param {Tr2RenderContext} renderContext Draw destination.
   * @returns {void}
   * @throws {Error} Until the concrete override is ported.
   * @carbon
   */
  SubmitGeometry(renderContext)
  {
    throw new Error("TriStepRenderDebug.SubmitGeometry is not implemented: The native point buffer and primitive-count submission path are not ported.");
  }
}
