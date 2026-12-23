import { BeClasses } from "#exposure/registry";
// Source: trinity/trinity/RenderJob/TriStepCopyRenderTarget.h
// Source: trinity/trinity/RenderJob/TriStepCopyRenderTarget.cpp
// Source: trinity/trinity/RenderJob/TriStepCopyRenderTarget_Blue.cpp
import { exposure as be } from "#be";
import { type } from "#schema";
import { TriRenderJob } from "../TriRenderJob.js";
import { TriRenderStep } from "./TriRenderStep.js";
import { ALResult, Failed, Tr2TextureSubresource } from "#trinityal";
import { TriTextureRes } from "#trinity/resources";
import { Tr2RenderTarget } from "../../core/device/Tr2RenderTarget.js";


/**
 * Step describing a copy out of one render target into another render target or
 * into a texture resource, including the source and destination sub-rectangles.
 */
@be.define({
  notOwned: [
    "Destination",
    "Source",
    "sourceViewport",
    "destinationViewport"
  ],
  name: "TriStepCopyRenderTarget",
  // TriStepCopyRenderTarget.h:20-21: the C++ base list, in Carbon's order.
  inherit: [ TriRenderStep ],
  members: [
    [ be.ATTR, "Destination", be.READWRITE ],
    [ be.ATTR, "destinationTexture", be.READWRITE ],
    [ be.ATTR, "Source", be.READWRITE ],
    [ be.ATTR, "sourceViewport", be.READWRITE ],
    [ be.ATTR, "destinationViewport", be.READWRITE ],
    [ be.METHOD, "__init__" ]
  ],
  chainTo: TriRenderStep
})

export class TriStepCopyRenderTarget extends TriRenderStep
{
  /** m_destinationRT (Tr2RenderTargetPtr) [READWRITE] */
  @type.object.ref("Tr2RenderTarget")
  Destination = null;

  /** m_destinationTexture (TriTextureResPtr) [READWRITE] */
  @type.object.ref("TriTextureRes")
  destinationTexture = null;

  /** m_sourceRT (Tr2RenderTargetPtr) [READWRITE] */
  @type.object.ref("Tr2RenderTarget")
  Source = null;

  /** m_sourceViewport (TriViewportPtr) [READWRITE] */
  @type.object.ref("TriViewport")
  sourceViewport = null;

  /** m_destinationViewport (TriViewportPtr) [READWRITE] */
  @type.object.ref("TriViewport")
  destinationViewport = null;

  /**
   * Reads the destination render target under Carbon's lower-case accessor name.
   *
   * @returns {Tr2RenderTarget|null} The destination render target.
   */
  get destination()
  {
    return this.Destination;
  }

  /**
   * Sets the destination render target, normalising a missing value to null.
   *
   * @param {Tr2RenderTarget|null} value The destination render target.
   */
  set destination(value)
  {
    this.Destination = value ?? null;
  }

  /**
   * Reads the source render target under Carbon's lower-case accessor name.
   *
   * @returns {Tr2RenderTarget|null} The source render target.
   */
  get source()
  {
    return this.Source;
  }

  /**
   * Sets the source render target, normalising a missing value to null.
   *
   * @param {Tr2RenderTarget|null} value The source render target.
   */
  set source(value)
  {
    this.Source = value ?? null;
  }

  /**
   * Carbon PyInitLowLevel (TriStepCopyRenderTarget_Blue.cpp:14-70): the
   * destination is cast to a render target, else to a texture resource.
   *
   * @implemented
   * @param {Tr2RenderTarget|TriTextureRes|null} [destination] The render target or texture resource copied into.
   * @param {Tr2RenderTarget|null} [source] The render target copied from.
   * @param {TriViewport|null} [destinationViewport] Where in the destination the copy lands.
   * @param {TriViewport|null} [sourceViewport] The region of the source that is copied; null copies all of it.
   */
  __init__(destination = null, source = null, destinationViewport = null, sourceViewport = null)
  {
    if (destination)
    {
      const renderTarget = BeClasses.DynamicCast(destination, Tr2RenderTarget);
      if (renderTarget) this.Destination = renderTarget;
      else
      {
        const texture = BeClasses.DynamicCast(destination, TriTextureRes);
        if (texture) this.destinationTexture = texture;
      }
    }
    this.Source = source ?? null;
    this.destinationViewport = destinationViewport ?? null;
    this.sourceViewport = sourceViewport ?? null;
  }

  /**
   * Carbon Execute (TriStepCopyRenderTarget.cpp:13-95): copy the source render
   * target into the destination render target's texture, or into the
   * destination texture resource's. A negative destination origin clamps to
   * zero and trims the same amount off the copied region; a source viewport
   * with no extent copies nothing.
   *
   * @implemented
   * @param {number} _realTime Real time in Blue ticks; unused.
   * @param {number} _simTime Simulation time in Blue ticks; unused.
   * @param {object} renderContext The render context the copy runs through.
   * @returns {number} RS_FAILED when a target has no surface or the copy fails, otherwise RS_OK.
   * @carbon
   */
  Execute(_realTime, _simTime, renderContext)
  {
    const destinationRT = this.Destination;
    const sourceRT = this.Source;

    if ((!destinationRT && !this.destinationTexture) || !sourceRT) return TriRenderJob.StepResult.RS_OK;

    // A target the idle sweep released has no surface until the device tick prepares it. Carbon's copy from or
    // into an invalid Tr2TextureAL fails, so the step fails the same way and copies on a later frame.
    if (!sourceRT.GetRenderTarget() || (destinationRT && !destinationRT.GetRenderTarget())) return TriRenderJob.StepResult.RS_FAILED;

    let destX = this.destinationViewport ? this.destinationViewport.x : 0;
    let destY = this.destinationViewport ? this.destinationViewport.y : 0;
    let result = ALResult.S_OK;

    if (destinationRT)
    {
      if (!this.sourceViewport)
      {
        const dest = Tr2TextureSubresource.create__MipLevel(0);
        dest.SetRect(destX, destY, destX + sourceRT.GetWidth(), destY + sourceRT.GetHeight());

        if (this.destinationViewport)
        {
          if (this.destinationViewport.x < 0)
          {
            dest.box.left = 0;
            dest.box.right = (sourceRT.GetWidth() + this.destinationViewport.x) >>> 0;
          }
          if (this.destinationViewport.y < 0)
          {
            dest.box.top = 0;
            dest.box.bottom = (sourceRT.GetHeight() + this.destinationViewport.y) >>> 0;
          }
        }
        result = destinationRT.GetRenderTarget().CopySubresourceRegion(dest, sourceRT.GetRenderTarget(), Tr2TextureSubresource.create__MipLevel(0), renderContext);
      }
      else
      {
        const vp = this.sourceViewport;
        const src = Tr2TextureSubresource.create__MipLevel(0);
        src.SetRect(vp.x >>> 0, vp.y >>> 0, (vp.x + vp.width) >>> 0, (vp.y + vp.height) >>> 0);
        if (vp.width <= 0 || vp.height <= 0) return TriRenderJob.StepResult.RS_OK;

        if (this.destinationViewport)
        {
          if (this.destinationViewport.x < 0)
          {
            destX = 0;
            src.box.right -= -this.destinationViewport.x;
          }
          if (this.destinationViewport.y < 0)
          {
            destY = 0;
            src.box.bottom -= -this.destinationViewport.y;
          }
        }

        const dest = Tr2TextureSubresource.create__MipLevel(0);
        dest.SetRect(destX, destY, destX + src.box.right - src.box.left, destY + src.box.bottom - src.box.top);

        result = destinationRT.GetRenderTarget().CopySubresourceRegion(dest, sourceRT.GetRenderTarget(), src, renderContext);
      }
    }
    else if (this.destinationTexture.GetTexture())
    {
      const destView = new Tr2TextureSubresource();
      destView.box.left = destX;
      destView.box.top = destY;

      const sourceView = new Tr2TextureSubresource();
      if (this.sourceViewport)
      {
        const vp = this.sourceViewport;
        sourceView.box.left = vp.x;
        sourceView.box.top = vp.y;
        sourceView.box.right = vp.x + vp.width;
        sourceView.box.bottom = vp.y + vp.height;
      }

      result = this.destinationTexture.GetTexture().CopySubresourceRegion(destView, sourceRT.GetRenderTarget(), sourceView, renderContext);
    }

    return Failed(result) ? TriRenderJob.StepResult.RS_FAILED : TriRenderJob.StepResult.RS_OK;
  }
}
