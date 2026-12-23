// Source: trinity/trinity/Sprite2d/Tr2Sprite2dRenderJob.h
// Source: trinity/trinity/Sprite2d/Tr2Sprite2dRenderJob.cpp
// Source: trinity/trinity/Sprite2d/Tr2Sprite2dRenderJob_Blue.cpp
import { exposure as be } from "#be";
// Promoted to hand-maintained source 2026-08-22; all portable behavior is implemented here.
import { vec2 } from "#math/vec2";
import { type } from "#schema";
import { ITr2SpriteObject } from "./ITr2SpriteObject.js";
import { Tr2SpriteObjectPickState } from "../generated/sprite2d/enums.js";
import { Tr2SpriteObjectBase } from "./Tr2SpriteObjectBase.js";
import { TelemetryZone } from "../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../global/statistics/trinityTelemetryCategory.js";

/** A Sprite2D leaf that executes an authored render job. */
@be.define({
  name: "Tr2Sprite2dRenderJob",
  // Tr2Sprite2dRenderJob.h:13: the C++ base list, in Carbon's order.
  inherit: [ Tr2SpriteObjectBase ],
  // Tr2Sprite2dRenderJob_Blue.cpp:10-19, in Carbon's order.
  interfaces: [ ITr2SpriteObject ],
  members: [
    [ be.ATTR, "renderJob", be.READWRITE ]
  ],
  chainTo: Tr2SpriteObjectBase
})
export class Tr2Sprite2dRenderJob extends Tr2SpriteObjectBase
{

  /**
   * Carbon method GatherSprites.
   *
   * @implemented
   * @param {Tr2Sprite2dScene} renderer Gathering scene; runs the render job when one is set and displayed.
   * @carbon
   */
  GatherSprites(renderer)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2Sprite2dRenderJob::GatherSprites");
    if (this.renderJob && this.display)
    {
      renderer.RunJob(this.renderJob);
    }
    TelemetryZone.end(zone);
  }

  /**
   * Carbon method PickPoint.
   *
   * @implemented
   * @param {number} x The pick x, in absolute coordinates.
   * @param {number} y The pick y, in absolute coordinates.
   * @param {Tr2Sprite2dScene} renderer Picking scene.
   * @returns {?Tr2Sprite2dRenderJob} This object when hit, or null.
   * @carbon
   */
  PickPoint(x, y, renderer)
  {
    if (!this.display || this.pickState !== Tr2SpriteObjectPickState.TR2_SPS_ON)
    {
      return null;
    }

    vec2.set(this._point, x, y);
    vec2.set(this._translation, this.displayX, this.displayY);
    if (!renderer.IsInside(
      this._point,
      this._translation,
      this.displayWidth,
      this.displayHeight,
      0
    ))
    {
      return null;
    }

    if (this.pickingMask && !this.pickingMask.SampleMask(
      renderer.InverseTransformPoint(this._point),
      this._translation,
      this.displayWidth,
      this.displayHeight
    ))
    {
      return null;
    }

    return this;
  }

  /**
   * Carbon method GetVertexCount.
   *
   * @implemented
   * @returns {number} Always 0.
   * @carbon
   */
  GetVertexCount()
  {
    return 0;
  }

  /** m_renderJob (TriRenderJobPtr) [READWRITE] */
  @type.object.ref("TriRenderJob")
  renderJob = null;

  /** PickPoint's Vector2( x, y ) temporary (Tr2Sprite2dRenderJob.cpp:36); Carbon has no member. @type {Float32Array} */
  _point = vec2.create();

  /** PickPoint's m_translation as a Vector2 (Tr2Sprite2dRenderJob.cpp:36); Carbon has no member. @type {Float32Array} */
  _translation = vec2.create();

}
