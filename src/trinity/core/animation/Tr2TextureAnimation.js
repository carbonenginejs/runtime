import { exposure as be } from "#be";

import { INotify } from "#exposure/interfaces/INotify";
// Source: trinity/trinity/Tr2TextureAnimation.h
// Source: trinity/trinity/Tr2TextureAnimation.cpp
import { IInitialize } from "#exposure/interfaces/IInitialize";
import * as CcpLog from "#logging";
import { meta, type } from "#schema";
import { blue } from "#blue";
import { BitmapDimensions } from "#imageio";
import { GetBytesPerPixel, PixelFormat, PixelFormatFromCanonical, TextureType, Tr2GpuUsage, Tr2CpuUsage } from "#consts/render-context";
import { CjsVtaFormat } from "#resource/formats/vta";
import { Tr2SubresourceData } from "../../../trinityal/Tr2HalHelperStructures/Tr2SubresourceData.js";
import { Tr2TextureSubresource } from "../../../trinityal/Tr2HalHelperStructures/Tr2TextureSubresource.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../context/Tr2RenderContext.js";
import { TelemetryZone } from "../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../global/statistics/trinityTelemetryCategory.js";

/** Advances a multi-channel texture flipbook, tracking frame and restart state per channel. */
@be.define({
  name: "Tr2TextureAnimation",
  // Tr2TextureAnimation.h:7-9: the C++ base list, in Carbon's order.
  inherit: [ IInitialize, INotify ],
  // Tr2TextureAnimation_Blue.cpp:11-32, in Carbon's order.
  interfaces: [ IInitialize, INotify ],
  members: [
    [ be.ATTR, "resPath", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "fps", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "time", be.READ ],
    [ be.ATTR, "frame", be.READ ],
    [ be.ATTR, "looped", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "paused", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "updateOnlyWhenRendered", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "RestartAnimation", be.WRAP ],
    [ be.METHOD, "GetChannelNames", be.WRAP ]
  ]
})
export class Tr2TextureAnimation extends IInitialize
{
  /** @carbon */
  _grids = [];

  /** @carbon */
  _asyncState = null;

  /** @carbon */
  _restartState = 0;

  /** m_fps (float) [READWRITE, PERSIST] */
  @type.float32
  fps = 1;

  /** m_frame (uint32_t) [READ] */
  @type.uint32
  frame = 0;

  /** m_time (float) [READ] */
  @type.float32
  time = 0;

  /** m_paused (bool) [READWRITE, PERSIST] */
  @type.boolean
  paused = false;

  /** m_updateOnlyWhenRendered (bool) [READWRITE, PERSIST] */
  @type.boolean
  updateOnlyWhenRendered = true;


  /** m_filename (std::wstring) [READWRITE, PERSIST, NOTIFY] */
  @type.wpath(".vta")
  @meta.ui({
    fileFilter: "Texture animations (*.vta)|*.vta"
  })
  resPath = "";

  /** m_looped (bool) [READWRITE, PERSIST] */
  @type.boolean
  looped = true;

  /**
   * Starts loading the authored VTA.
   *
   * @adapted Schedules promise-based reads and decoding instead of native queues.
   * @returns {boolean} True; asynchronous failures are reported by the load task.
   * @carbon
   */
  Initialize()
  {
    this.ReadData();
    return true;
  }

  /**
   * Reloads after a notification, matching Carbon's unconditional reload hook.
   *
   * @returns {boolean} True.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember()
  {
    this.ReadData();
    return true;
  }

  /**
   * Cancels the previous load, drops the grid textures and reads the current path.
   *
   * @adapted The shared resource manager supplies bytes through its injected
   *   sources; CjsVtaFormat streams decoded frames. No filesystem access is owned
   *   here. Like Carbon's `m_grids.clear()` (Tr2TextureAnimation.cpp:258) the
   *   textures are only released, never destroyed: a realized resource set may
   *   still bind one, since the parameter invalidates only on an `animation` edit.
   * @returns {Promise<boolean>} Whether the initial frame decoded successfully.
   * @carbon
   */
  ReadData()
  {
    this._clear();
    if (!this.resPath)
    {
      return Promise.resolve(true);
    }
    this._asyncState = { cancel: false, bitmapsReady: false, bytes: null, decoder: null, frameData: null, pending: null, error: null };
    return this._queue(Tr2TextureAnimation.readFile);
  }

  /**
   * Captures the request's path and state, marking its decoded frame unavailable.
   *
   * @adapted A JavaScript record replaces the native shared-state request object.
   *   Carbon swaps `.vta` for `_lowdetail.vta` here when the LOD manager's low-res
   *   VTA setting is on (Tr2TextureAnimation.cpp:286-291); that swap is not done,
   *   because files are always fetched and never limited to a local low-detail install.
   * @returns {object} Request record.
   * @carbon
   */
  MakeRequest()
  {
    this._asyncState.bitmapsReady = false;
    return { filename: this.resPath, state: this._asyncState };
  }

  /**
   * Realizes frame zero and advances at most one ready frame per call.
   *
   * @adapted Uses the ambient render context and asynchronous format iterator.
   *   The strict time > 1 threshold, remainder, pause and restart ordering match
   *   Carbon. Texture identity stays stable across frame uploads.
   * @param {number} dt Elapsed seconds.
   * @returns {void}
   * @carbon
   */
  AdvanceTime(dt)
  {
    const state = this._asyncState;
    if (!state)
    {
      return;
    }
    if (state.bitmapsReady && this._grids.length === 0)
    {
      const context = Tr2RenderContext_GetMainThreadRenderContext();
      const grids = state.frameData.grids;
      for (let i = 0; i < grids.length; i++)
      {
        const grid = grids[i];
        // The decoder bitmap is a volume in the grid's own format
        // (imageio/VtaHandler.cpp:432); pitches follow it as cpp:151-152 do.
        const dimensions = BitmapDimensions.create__TypeFormatWidthHeightDepthMipCount(TextureType.TEX_TYPE_3D, this._gridPixelFormat(grid), grid.width, grid.height, grid.depth, 1);
        const pitch = dimensions.GetMipPitch(0);
        const texture = context.CreateTexture(dimensions, {
          gpuUsage: Tr2GpuUsage.SHADER_RESOURCE, cpuUsage: Tr2CpuUsage.WRITE,
          initialData: [new Tr2SubresourceData(grid.frames[0], pitch, pitch * dimensions.GetMipHeight(0))]
        });
        if (!texture)
        {
          CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "%s %s %s", "Tr2TextureAnimation failed to create texture", this.resPath, grid.name);
        }
        this._grids.push({ name: grid.name, frame: texture });
      }
      this.frame = 0;
      this.time = 0;
      this._restartState = Tr2TextureAnimation.RestartState.NotRestarting;
      this._queue(Tr2TextureAnimation.decodeNextFrame);
    }
    if (this._grids.length === 0)
    {
      return;
    }
    if (this._restartState === Tr2TextureAnimation.RestartState.WaitingToRestart)
    {
      if (state.bitmapsReady)
      {
        this._queue(Tr2TextureAnimation.restartAndDecodeFrame);
        this._restartState = Tr2TextureAnimation.RestartState.WaitingForFrame;
      }
      return;
    }
    if (this._restartState === Tr2TextureAnimation.RestartState.WaitingForFrame)
    {
      if (state.bitmapsReady)
      {
        this.UpdateGrids();
        this._queue(Tr2TextureAnimation.decodeNextFrame);
        this.frame = 0;
        this.time = 0;
        this._restartState = Tr2TextureAnimation.RestartState.NotRestarting;
      }
      return;
    }
    if (!this.paused)
    {
      // Carbon: float dt, float m_fps (Tr2TextureAnimation.h:77, cpp:200).
      this.time = Math.fround(this.time + Math.fround(Math.fround(dt) * Math.fround(this.fps)));
      if (this.time > 1 && state.bitmapsReady)
      {
        const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2TextureAnimation::AdvanceTime");
        try
        {
          this.frame++;
          if (this.frame >= state.frameData.frameCount)
          {
            if (!this.looped)
            {
              this.frame--;
              this.time = 1;
              return;
            }
            this.frame = 0;
          }
          this.time %= 1;
          this.UpdateGrids();
          this._queue(Tr2TextureAnimation.decodeNextFrame);
        }
        finally
        {
          TelemetryZone.end(zone);
        }
      }
    }
  }

  /**
   * Uploads the decoded frame to each existing volume texture.
   *
   * @adapted Calls the active AL backend through the ambient render context.
   * @returns {void}
   * @carbon
   */
  UpdateGrids()
  {
    const context = Tr2RenderContext_GetMainThreadRenderContext();
    for (let i = 0; i < this._grids.length; i++)
    {
      const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "UpdateSubresource");
      const grid = this._asyncState.frameData.grids[i];
      const texture = this._grids[i].frame;
      if (texture)
      {
        const pitch = grid.width * GetBytesPerPixel(this._gridPixelFormat(grid));
        texture.UpdateSubresource(Tr2TextureSubresource.create__MipLevel(0), grid.frames[0], pitch, pitch * grid.height, context);
      }
      TelemetryZone.end(zone);
    }
  }

  /**
   * Schedules frame zero once the pending decode finishes.
   *
   * @adapted Promises replace native worker tasks.
   * @returns {void}
   */
  @meta.ui({
    favorite: true
  })
  RestartAnimation()
  {
    if (this._restartState === Tr2TextureAnimation.RestartState.NotRestarting)
    {
      // Bug (Tr2TextureAnimation.cpp:239; Carbon known defect CE-376): the state is null until a path is read, and
      // it is used without a check, so this throws where Carbon crashes.
      if (this._asyncState.bitmapsReady)
      {
        this._queue(Tr2TextureAnimation.restartAndDecodeFrame);
        this._restartState = Tr2TextureAnimation.RestartState.WaitingForFrame;
      }
      else
      {
        this._restartState = Tr2TextureAnimation.RestartState.WaitingToRestart;
      }
    }
  }

  /**
   * Returns names of realized channels in file order.
   *
   * @adapted Returns a JavaScript array instead of a vector of shared strings.
   * @returns {string[]} Channel names.
   */
  GetChannelNames()
  {
    return this._grids.map(grid => grid.name);
  }

  /**
   * Returns the current channel texture, or null if it is unavailable.
   *
   * @adapted Returns the live AL object instead of a native shared-handle copy.
   * @param {string} channel Channel name.
   * @returns {object|null} Texture handle.
   * @carbon
   */
  GetTexture(channel)
  {
    const grids = this._grids;
    for (let i = 0; i < grids.length; i++)
    {
      const grid = grids[i];
      if (grid.name === channel)
      {
        return grid.frame;
      }
    }
    return null;
  }

  /**
   * @implemented
   * @returns {boolean} Whether the owner should advance only when rendered.
   * @carbon
   */
  UpdateOnlyWhenRendered()
  {
    return this.updateOnlyWhenRendered;
  }

  /**
   * Cancels the pending load and drops the grid textures.
   *
   * Custom: Stands in for Carbon's destructor, which only sets `cancel` on the
   * shared state (Tr2TextureAnimation.cpp:103-109); the grid textures are freed
   * by refcount when their last holder lets go. Here each grid's texture
   * handle, created by this animation, is destroyed (`_clear`), releasing this
   * animation's share; a bound resource set may still hold its own.
   *
   *
   * @returns {void}
   * Carbon: ~Tr2TextureAnimation (trinity/trinity/Tr2TextureAnimation.cpp:103-109).
   * @adapted Existing JS cleanup runs through graph dispatch; ownership and callers are unchanged.
   */
  _Destructor()
  {
    this._clear();
  }

  /**
   * Cancels the load and destroys the grid textures.
   *
   * Marks any pending load cancelled, destroys each grid's frame texture and empties the grid list.
   */
  _clear()
  {
    if (this._asyncState) this._asyncState.cancel = true;
    this._asyncState = null;
    const grids = this._grids;
    for (let i = 0; i < grids.length; i++)
    {
      const grid = grids[i];
      if (grid.frame) grid.frame.Destroy();
    }
    this._grids = [];
  }

  /**
   * Maps a decoded grid's canonical format string to its PixelFormat.
   * @param {object} grid Decoded grid.
   * @returns {number} PixelFormat value, or PIXEL_FORMAT_UNKNOWN.
   */
  _gridPixelFormat(grid)
  {
    return PixelFormatFromCanonical[grid.format] ?? PixelFormat.PIXEL_FORMAT_UNKNOWN;
  }

  /**
   * Schedules one decode task and reports failures without unhandled rejections.
   *
   * @param {Function} operation The decode task, called with a new request from `MakeRequest`.
   * @returns {Promise<boolean>} Resolves to true when the task finished uncancelled, false on cancel or failure.
   */
  _queue(operation)
  {
    const request = this.MakeRequest();
    request.state.pending = Promise.resolve().then(() => operation.call(Tr2TextureAnimation, request)).then(() => !request.state.cancel).catch(error =>
    {
      if (!request.state.cancel)
      {
        request.state.error = error;
        CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "%s %s %s", "Tr2TextureAnimation decode failed", request.filename, error);
      }
      return false;
    });
    return request.state.pending;
  }

  /**
   * Loads cached source bytes, then decodes frame zero.
   *
   * @adapted The resource manager and DecompressionStream replace native IO tasks.
   * @param {object} request Captured load request.
   * @returns {Promise<void>} Completion of the first decode.
   * @carbon
   */


  static async readFile(request)
  {
    const bytes = await blue.resMan.ReadResource(request.filename);
    if (request.state.cancel) return;
    request.state.bytes = bytes;
    await this.decodeFirstFrame(request);
  }

  /**
   * Creates fresh grid decoders and prepares frame zero.
   *
   * @adapted Uses the format's asynchronous frame iterator.
   * @param {object} request Captured load request.
   * @returns {Promise<void>} Decode completion.
   * @carbon
   */


  static async decodeFirstFrame(request)
  {
    request.state.decoder = CjsVtaFormat.readFrames(request.state.bytes);
    await this.decodeNextFrame(request);
  }

  /**
   * Prepares the next frame, restarting the delta chain at end of file.
   *
   * @adapted Uses promise completion instead of an atomic worker-ready flag.
   * @param {object} request Captured load request.
   * @returns {Promise<void>} Decode completion.
   * @carbon
   */


  static async decodeNextFrame(request)
  {
    const state = request.state;
    if (state.cancel) return;
    let next = await state.decoder.next();
    if (state.cancel) return;
    if (next.done)
    {
      state.decoder = CjsVtaFormat.readFrames(state.bytes);
      next = await state.decoder.next();
    }
    if (state.cancel) return;
    state.frameData = next.value;
    state.bitmapsReady = true;
  }

  /**
   * Rewinds the format decoder and prepares frame zero.
   *
   * @adapted Recreates the asynchronous iterator instead of native decoder reset.
   * @param {object} request Captured load request.
   * @returns {Promise<void>} Decode completion.
   * @carbon
   */


  static async restartAndDecodeFrame(request)
  {
    await this.decodeFirstFrame(request);
  }

  /** @carbon */
  static RestartState = Object.freeze({ NotRestarting: 0, WaitingToRestart: 1, WaitingForFrame: 2 });
}
