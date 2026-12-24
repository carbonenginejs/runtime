// Source: trinity/trinity/RenderJob/TriStepRenderDebug.h
import { exposure as be } from "#be";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { TriRenderStep } from "./TriRenderStep.js";
import { IRenderCallback } from "../../core/IRenderCallback.js";
import { ITr2DebugRenderer } from "../../core/ITr2DebugRenderer.js";
import { TriLineSet } from "../../core/line/TriLineSet.js";
import { Tr2Renderer } from "../../core/Tr2Renderer.js";
import { TriDebugFont, TriDebugFontStyle, TriDebugTextRenderer } from "../../core/TriDebugTextRenderer.js";
import { TriDebugResourceHelper } from "../../core/TriDebugResourceHelper.js";
import { blue } from "#blue";
import { formatMessage } from "#logging";
import { Topology } from "#consts/render-context";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";

/**
 * A render step that accumulates debug points, lines, boxes and 2D/3D text for one frame and draws them when it runs.
 */
@be.define({
  name: "TriStepRenderDebug",
  // TriStepRenderDebug.h:18-20: the C++ base list, in Carbon's order.
  inherit: [ TriRenderStep, ITr2DebugRenderer, IRenderCallback ],
  // TriStepRenderDebug_Blue.cpp:12-14, in Carbon's order.
  interfaces: [ TriRenderStep, ITr2DebugRenderer ],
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

  /** m_data: room for NUM_POINTS_MAX VertexPosColor points (TriStepRenderDebug.cpp:24). */
  _data = new Uint8Array(TriStepRenderDebug.NUM_POINTS_MAX * (3 * 4 + 4));

  /** _data's floats, for the point positions. */
  _dataFloat32 = new Float32Array(this._data.buffer);

  /** _data's 32-bit words, for the point colours. */
  _dataUint32 = new Uint32Array(this._data.buffer);

  /** m_curData: the byte offset in _data where the next point goes. */
  _curData = 0;

  /** m_numPrimitives: the points queued this frame. */
  _numPrimitives = 0;

  /** m_textRenderer: the 2D text queued this frame (TriStepRenderDebug.cpp:27-28). */
  _textRenderer = null;

  /** m_projectedTextRenderer: draws the 3D text at its projected position (TriStepRenderDebug.cpp:30-31). */
  _projectedTextRenderer = null;

  /**
   * The 3D text queued this frame: Carbon's `m_projectedText`, a `TrackableStdList<ProjectedTextEntry>`
   * (TriStepRenderDebug.h:76-83). Not a Blue list.
   */
  @type.array({ kind: "rawStruct", className: "TriStepRenderDebug::ProjectedTextEntry" })
  text3d = [];

  /** m_autoClear (bool) [READWRITE] */
  @type.boolean
  autoClear = true;

  /** NUM_POINTS_MAX (TriStepRenderDebug.cpp:12). */
  static NUM_POINTS_MAX = 32000;

  /**
   * Carbon TriStepRenderDebug (TriStepRenderDebug.cpp:16-32): makes the two text renderers and prepares them.
   *
   * @carbon
   */
  constructor()
  {
    super();
    this._textRenderer = new TriDebugTextRenderer();
    this._textRenderer.PrepareResources();

    this._projectedTextRenderer = new TriDebugTextRenderer();
    this._projectedTextRenderer.PrepareResources();
  }

  /**
   * Deletes the two text renderers.
   *
   * Carbon: ~TriStepRenderDebug (trinity/trinity/RenderJob/TriStepRenderDebug.cpp:34-44).
   *
   * @implemented
   * @returns {void}
   */
  _Destructor()
  {
    blue.desMan.FinalDelete(this._textRenderer);
    blue.desMan.FinalDelete(this._projectedTextRenderer);
  }

  /**
   * Carbon method Clear (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   */
  Clear()
  {
    this._curData = 0;
    this._numPrimitives = 0;
    this.lineSet.Clear();
    this._textRenderer.Clear();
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
    this.DrawLine__FromColorToColor(from, fromColor, to, toColor);
  }

  /**
   * Carbon's `DrawLine( from, to, color )` (TriStepRenderDebug.cpp:119-122): a line in one colour.
   *
   * @implemented
   * @param {vec3} from The line's start.
   * @param {vec3} to The line's end.
   * @param {number} [color] The packed colour.
   * @returns {void}
   * @carbon
   */
  DrawLine__Color(from, to, color = 0xffffffff)
  {
    this.lineSet.Add(from, color, to, color);
  }

  /**
   * Carbon's `DrawLine( from, fromColor, to, toColor )` (TriStepRenderDebug.cpp:124-127).
   *
   * @implemented
   * @param {vec3} from The line's start.
   * @param {number} fromColor The packed colour at the start.
   * @param {vec3} to The line's end.
   * @param {number} toColor The packed colour at the end.
   * @returns {void}
   * @carbon
   */
  DrawLine__FromColorToColor(from, fromColor, to, toColor)
  {
    this.lineSet.Add(from, fromColor, to, toColor);
  }

  /**
   * Queues white points for Execute's point list, while they fit under NUM_POINTS_MAX (TriStepRenderDebug.cpp:96-117).
   *
   * @adapted JavaScript has no pointer arithmetic: points is a Float32Array stepped stride / 4 floats at a time, so a
   *   stride that is not a multiple of 4 is not supported.
   * @param {number} numPoints The number of points.
   * @param {Float32Array} points The points, each starting with three floats.
   * @param {number} stride The bytes from one point to the next.
   * @returns {void}
   * @carbon
   */
  DrawPointCloud(numPoints, points, stride)
  {
    if (this._numPrimitives + numPoints < TriStepRenderDebug.NUM_POINTS_MAX)
    {
      let dst = this._curData / 4;
      let src = 0;
      for (let i = 0; i < numPoints; ++i)
      {
        this._dataFloat32[dst] = points[src];
        this._dataFloat32[dst + 1] = points[src + 1];
        this._dataFloat32[dst + 2] = points[src + 2];

        dst += 3;
        this._dataUint32[dst] = 0xffffffff;

        ++dst;

        src += stride / 4;
      }

      this._curData += numPoints * (3 * 4 + 4);
      this._numPrimitives += numPoints;
    }
  }

  /**
   * Carbon DrawPlane (TriStepRenderDebug.cpp:199-201), which draws nothing.
   *
   * @implemented
   * @param {vec4} _planeEquation The plane; unused, as in Carbon.
   * @param {number} _segments The segments; unused, as in Carbon.
   * @param {number} [_color] The packed colour; unused, as in Carbon.
   * @returns {void}
   * @carbon
   */
  DrawPlane(_planeEquation, _segments, _color = 0xffffffff)
  {
  }

  /**
   * Queues the transform's axes, x red, y green and z blue, each scale units long (TriStepRenderDebug.cpp:203-213).
   *
   * @implemented
   * @param {mat4} m The transform.
   * @param {number} [scale] The axis length.
   * @returns {void}
   * @carbon
   */
  DrawAxes(m, scale = 1)
  {
    const { vec3_0, vec3_1, vec3_2, vec3_3 } = TriStepRenderDebug.scratch;
    const origin = vec3.transformMat4(vec3_0, vec3.set(vec3_0, 0, 0, 0), m);
    const xAxis = vec3.transformMat4(vec3_1, vec3.set(vec3_1, scale, 0, 0), m);
    const yAxis = vec3.transformMat4(vec3_2, vec3.set(vec3_2, 0, scale, 0), m);
    const zAxis = vec3.transformMat4(vec3_3, vec3.set(vec3_3, 0, 0, scale), m);

    this.lineSet.Add(origin, 0xffff0000, xAxis, 0xffff0000);
    this.lineSet.Add(origin, 0xff00ff00, yAxis, 0xff00ff00);
    this.lineSet.Add(origin, 0xff0000ff, zAxis, 0xff0000ff);
  }

  /**
   * Carbon's `Printf( x, y, color, msg, ... )` (TriStepRenderDebug.cpp:139-152): queues the text in a 1024 by 512
   * rectangle at x, y.
   *
   * @implemented
   * @param {number} x The left edge in pixels.
   * @param {number} y The top edge in pixels.
   * @param {number} color The packed colour.
   * @param {string} msg The printf format.
   * @param {...*} args The format's arguments.
   * @returns {void}
   * @carbon
   */
  Printf__XY(x, y, color, msg, ...args)
  {
    const rect = { top: y, left: x, bottom: y + 512, right: x + 1024 };

    this._textRenderer.Vprintf(TriDebugFont.TRI_DBG_FONT_SMALL, rect, TriDebugFontStyle.TRI_DFS_LEFT, Tr2Renderer.colorToVec4(TriStepRenderDebug.scratch.vec4_0, color), msg, args);
  }

  /**
   * Carbon's `Printf( rect, format, color, msg, ... )` (TriStepRenderDebug.cpp:154-161): queues the text formatted
   * into the rectangle.
   *
   * @implemented
   * @param {{left: number, top: number, right: number, bottom: number}} rect The rectangle.
   * @param {number} format TriDebugFontStyle bits.
   * @param {number} color The packed colour.
   * @param {string} msg The printf format.
   * @param {...*} args The format's arguments.
   * @returns {void}
   * @carbon
   */
  Printf__Rect(rect, format, color, msg, ...args)
  {
    this._textRenderer.Vprintf(TriDebugFont.TRI_DBG_FONT_SMALL, rect, format, Tr2Renderer.colorToVec4(TriStepRenderDebug.scratch.vec4_0, color), msg, args);
  }

  /**
   * Carbon's `Printf( pos, color, msg, ... )` (TriStepRenderDebug.cpp:163-180): formats the text, cut to 1023
   * characters as Carbon's 1024-character buffer cuts it, and queues it to be projected from the position.
   *
   * @implemented
   * @param {vec3} pos The world position.
   * @param {number} color The packed colour.
   * @param {string} msg The printf format.
   * @param {...*} args The format's arguments.
   * @returns {void}
   * @carbon
   */
  Printf__Pos(pos, color, msg, ...args)
  {
    this.text3d.push({ position: vec3.clone(pos), color, message: formatMessage(msg, args).slice(0, 1023) });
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
   * @adapted a conversion in the message throws for want of an argument, where Carbon's reads past its va_list (CE-431);
   *   the colour is coerced to a uint32 and the message to a string.
   * @param {vec3} position The world position the text is projected from.
   * @param {number} color The text colour as a packed 32-bit value.
   * @param {string} message The text.
   */
  Print3D(position, color, message)
  {
    // Bug (TriStepRenderDebug.cpp:171; Carbon known defect CE-431): the caller's text is vsnprintf_s's format string.
    this.Printf__Pos(position, Number(color) >>> 0, String(message));
  }

  /**
   * Carbon method Print2D (MAP_METHOD_AND_WRAP).
   *
   * @adapted a conversion in the message throws for want of an argument, where Carbon's reads past its va_list (CE-431);
   *   x and y are coerced to int32, the colour to a uint32 and the message to a string.
   * @param {number} x The text's left edge in pixels.
   * @param {number} y The text's top edge in pixels.
   * @param {number} color The text colour as a packed 32-bit value.
   * @param {string} message The text.
   */
  Print2D(x, y, color, message)
  {
    // Bug (TriStepRenderDebug.cpp:150, 217; Carbon known defect CE-431): the caller's text is Vprintf's format string.
    this.Printf__XY(Number(x) | 0, Number(y) | 0, Number(color) >>> 0, String(message));
  }

  /**
   * Carbon method Print2Df (MAP_METHOD_AND_WRAP).
   *
   * @adapted a conversion in the message throws for want of an argument, where Carbon's reads past its va_list (CE-431);
   *   x, y, width and height are coerced to int32, the format and colour to uint32 and the message to a string.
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
    const rect = { left: Number(x) | 0, top: Number(y) | 0, right: Number(width) | 0, bottom: Number(height) | 0 };
    this.Printf__Rect(rect, Number(color) >>> 0, Number(format) >>> 0, String(message));
  }

  /**
   * Draws the queued points, lines, projected 3D text and 2D text, then clears them under autoClear
   * (TriStepRenderDebug.cpp:54-92).
   *
   * @implemented
   * @param {number} _realTime Real time in Blue ticks; unused.
   * @param {number} _simTime Simulation time in Blue ticks; unused.
   * @param {object} renderContext The render context to draw through.
   * @returns {number} RS_OK.
   * @carbon
   */
  Execute(_realTime, _simTime, renderContext)
  {
    // Render point clouds
    const debugResourceHelper = TriDebugResourceHelper.g_debugResourceHelper();
    renderContext.GetEffectStateManager().ApplyVertexDeclaration(debugResourceHelper.GetVertexPosColorDecl());
    debugResourceHelper.GetEffect().Render(this, renderContext);

    // Render lines
    this.lineSet.Render(renderContext);

    const viewport = renderContext.GetViewport();

    const { vec3_0, vec4_0 } = TriStepRenderDebug.scratch;
    const text3d = this.text3d;
    for (let i = 0; i < text3d.length; i++)
    {
      const e = text3d[i];
      const screenPos = Tr2Renderer.ProjectWorldToScreen(e.position, viewport, vec3_0);

      if (screenPos[2] > 0 && screenPos[2] < 1)
      {
        const top = Math.trunc(screenPos[1]);
        const left = Math.trunc(screenPos[0]);
        const rect = { top, left, bottom: top + 512, right: left + 1024 };

        // Bug (TriStepRenderDebug.cpp:80; Carbon known defect CE-431): the formatted text is the format string again.
        this._projectedTextRenderer.PrintfImmediate(renderContext, TriDebugFont.TRI_DBG_FONT_SMALL, rect, TriDebugFontStyle.TRI_DFS_LEFT, Tr2Renderer.colorToVec4(vec4_0, e.color), e.message);
      }
    }

    // Render text
    this._textRenderer.Render(renderContext);

    if (this.autoClear)
    {
      this.Clear();
    }
    return TriRenderStep.Result.RS_OK;
  }

  /** Execute's projected position, DrawAxes' axis ends, and the colours handed to the text renderers. */
  static scratch = { vec3_0: vec3.create(), vec3_1: vec3.create(), vec3_2: vec3.create(), vec3_3: vec3.create(), vec4_0: vec4.create() };


  /**
   * Draws the queued points as a point list (TriStepRenderDebug.cpp:46-50).
   *
   * Bug (TriStepRenderDebug.cpp:46-50, :96-117; Carbon known defect CE-451): each point is 16 bytes, a position and a
   * colour, but the draw strides 12, so every point after the first is read misaligned.
   *
   * @implemented
   * @param {Tr2RenderContext} renderContext Draw destination.
   * @returns {void}
   * @carbon
   */
  SubmitGeometry(renderContext)
  {
    renderContext.SetTopology(Topology.TOP_POINTS);
    renderContext.DrawPrimitiveUP(this._numPrimitives, this._data, 3 * 4);
  }
}
