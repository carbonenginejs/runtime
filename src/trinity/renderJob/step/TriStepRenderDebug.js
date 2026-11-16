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
@be.define("TriStepRenderDebug")
// TriStepRenderDebug.h:18-20 after TriRenderStep (the extends); ITr2DebugRenderer is not ported yet, so it is left out.
@be.inherit(IRenderCallback)
@be.mapInterface(TriRenderStep)
@be.exposureChainTo(TriRenderStep)
export class TriStepRenderDebug extends TriRenderStep
{

  @type.object.weak("TriLineSet")
  lineSet = new TriLineSet();

  @type.list("TriDebugText2D")
  text2d = [];

  @type.list("TriDebugText3D")
  text3d = [];

  /** m_autoClear (bool) [READWRITE] */
  @be.mapAttribute(be.READWRITE)
  @type.boolean
  autoClear = true;

  /**
   * Carbon method Clear (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   */
  @be.mapMethodAndWrap()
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
   */
  @be.mapMethodAndWrap()
  DrawBox(min, max, color = 0xffffffff)
  {
    this.lineSet.AddBox(min, max, color);
  }

  /**
   * Carbon method DrawCapsule (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   */
  @be.mapMethodAndWrap()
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
   */
  @be.mapMethodAndWrap()
  DrawCone(start, end, radius, segments, color = 0xffffffff)
  {
    this.lineSet.AddCone(start, end, radius, segments, color);
  }

  /**
   * Carbon method DrawCylinder (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   */
  @be.mapMethodAndWrap()
  DrawCylinder(start, end, radius, segments, color = 0xffffffff)
  {
    this.lineSet.AddCylinder(start, end, radius, segments, color);
  }

  /**
   * Carbon method DrawLine -> PyDrawLine (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   */
  @be.mapMethodAndWrap()
  DrawLine(from, fromColor, to, toColor)
  {
    this.lineSet.Add(from, fromColor, to, toColor);
  }

  /**
   * Carbon method DrawSphere (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   */
  @be.mapMethodAndWrap()
  DrawSphere(center, radius, segments, color = 0xffffffff)
  {
    this.lineSet.AddSphere(center, radius, segments, color);
  }

  /**
   * Carbon method Print3D (MAP_METHOD_AND_WRAP).
   *
   * @adapted
   */
  @be.mapMethodAndWrap()
  Print3D(position, color, message)
  {
    this.text3d.push({ position: vec3.clone(position), color: Number(color) >>> 0, message: String(message) });
  }

  /**
   * Carbon method Print2D (MAP_METHOD_AND_WRAP).
   *
   * @adapted
   */
  @be.mapMethodAndWrap()
  Print2D(x, y, color, message)
  {
    this.text2d.push({ x: Number(x) | 0, y: Number(y) | 0, width: 1024, height: 512, format: 0, color: Number(color) >>> 0, message: String(message) });
  }

  /**
   * Carbon method Print2Df (MAP_METHOD_AND_WRAP).
   *
   * @adapted
   */
  @be.mapMethodAndWrap()
  Print2Df(x, y, width, height, format, color, message)
  {
    this.text2d.push({ x: Number(x) | 0, y: Number(y) | 0, width: Number(width) | 0, height: Number(height) | 0, format: Number(format) >>> 0, color: Number(color) >>> 0, message: String(message) });
  }

  /**
   * Draws the accumulated debug lines and text, then clears them for the next
   * frame. Not ported: Carbon draws through its debug resource helper and
   * fonts (TriStepRenderDebug.cpp:57-64).
   *
   * @notImplemented
   */

  Execute(_realTime, _simTime, _renderContext)
  {
    throw new Error("TriStepRenderDebug.Execute is not ported yet; it needs the debug resource helper and fonts.");
  }

}
