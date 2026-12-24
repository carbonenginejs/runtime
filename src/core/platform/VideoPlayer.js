import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
import { INotify } from "#exposure/interfaces/INotify";
import { IBlueEvents } from "../../blue/interfaces/IBlueEvents.js";
// Source: videoplayer/VideoPlayer.h, videoplayer/VideoPlayer.cpp:104-247
// Browser adaptation: HTML media owns decoding, presentation and audio clocks.
// Resource paths and playlist policy remain with VideoPlaylistController.
import { type, meta } from "#schema";
import { State } from "./video/enums.js";
import { Tr2PlatformInfo } from "./Tr2PlatformInfo.js";
import { Webgl2LightAveraging, WebgpuLightAveraging } from "#consts/render-context";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../trinity/core/context/Tr2RenderContext.js";
import { BitmapDimensions } from "#imageio";
import { UpdateVideoTexture, ClearVideoTexture } from "../../trinity/core/Tr2ImageIOHelpers.js";
import { PixelFormat, Tr2CpuUsage, Tr2GpuUsage } from "#consts/render-context";

/** Carbon VideoPlayer using browser-decoded frames and ordinary texture bindings. */
export class VideoPlayer extends INotify
{
  /** @carbon */
  _bgraTexture = null;

  _texture = null;

  _uploadedSource = null;

  _uploadedSerial = -1;

  /**
   * Carbon's weak texture property; the shared playlist owns the resource.
   *
   * @carbon
   * @returns {import("../../trinity/resources/texture/TriTextureRes.js").TriTextureRes|null} The result of
   *   GetBgraTexture.
   */
  get bgraTexture() { return this.GetBgraTexture(); }

  /**
   * Assign a target and invalidate the last uploaded presentation serial.
   *
   * @carbon
   * @param {import("../../trinity/resources/texture/TriTextureRes.js").TriTextureRes|null} texture The texture
   *   resource, passed to SetBgraTexture.
   */
  set bgraTexture(texture) { this.SetBgraTexture(texture); }

  /** @carbon */
  onStateChange = null;

  /** @carbon */
  onError = null;

  /** @carbon */
  onCreateTextures = null;

  /** @carbon */
  video = null;

  error = null;

  autoplayBlocked = false;

  averageColorError = null;

  _generation = 0;

  _frameCallback = null;

  _sampleRequest = null;

  _watchdog = null;

  /** The host time of the last progress the watchdog counts, a presented frame or its arming, in milliseconds. */
  _progressTime = 0;

  _objectUrl = null;

  _listeners = [];

  _paused = false;

  _lastSampleTime = -Infinity;

  _lastFrame = -1;

  _serial = 0;

  _state = State.UNINITIALIZED;

  stats = { frames: 0, samples: 0, samplingMilliseconds: 0 };

  /**
   * The injected browser host (window-like); set by the constructor.
   * @type {object|null}
   */
  _host = null;

  /**
   * Minimum milliseconds between average-colour samples; set by the constructor.
   * @type {number}
   */
  _sampleInterval = 0;

  /**
   * Milliseconds without a frame before the stall watchdog fires; set by the
   * constructor.
   * @type {number}
   */
  _stallTimeout = 0;

  /**
   * Returns the render context used for uploads; set by the constructor.
   * @type {Function|null}
   */
  _getRenderContext = null;

  /**
   * Whether playback keeps the media's audio; set by the constructor.
   * @type {boolean}
   */
  _withSound = false;

  /**
   * The texture storage the last average-colour sample was taken from, or null.
   * @type {object|null}
   */
  _averageTexture = null;

  /**
   * Browser host injection keeps imports headless and permits deterministic lifecycle tests.
   *
   * Throws RangeError when `sampleInterval` or `stallTimeout` is not a finite number of at least 1.
   *
   * @param {object} [options={}] Player options.
   * @param {object} [options.host=globalThis] Window-like host that supplies `document`, `URL`, `Blob`,
   *   `performance` and the timers.
   * @param {number} [options.sampleInterval=125] Minimum milliseconds between average-colour samples.
   * @param {number} [options.stallTimeout=15000] Milliseconds without a frame before playback fails as stalled.
   * @param {Function} [options.getRenderContext=Tr2RenderContext_GetMainThreadRenderContext] Returns the render
   *   context that frames are uploaded through.
   * @param {boolean} [options.withSound=false] Whether playback keeps the media's audio; false mutes it.
   */
  constructor({ host = globalThis, sampleInterval = 125, stallTimeout = 15000,
    getRenderContext = Tr2RenderContext_GetMainThreadRenderContext, withSound = false } = {})
  {
    super();
    if (!Number.isFinite(sampleInterval) || sampleInterval < 1
      || !Number.isFinite(stallTimeout) || stallTimeout < 1) throw new RangeError("Invalid video sampling or timeout options");
    this._host = host;
    this._sampleInterval = sampleInterval;
    this._stallTimeout = stallTimeout;
    this._getRenderContext = getRenderContext;
    this._withSound = withSound;
  }

  /**
   * Carbon Create; browser takes acquired bytes, with its native decoder replacing VideoController.
   *
   * Releases the previous media, builds a video element over an object URL of the bytes, listens for its playback
   * events and frames, enters BUFFERING and resumes unless paused. Throws Error when the host has no document or the
   * video element has no `requestVideoFrameCallback`.
   *
   * @adapted an HTML video element over the bytes replaces VideoController, and the audio sink and track are unused.
   * @param {BlobPart} stream The encoded video bytes.
   * @param {*} [_audioSink=null] Unused; the browser plays the media's own audio.
   * @param {number} [_audioTrack=0] Unused.
   * @param {boolean} [looped=false] Whether the video loops.
   * @returns {boolean} Always true.
   */
  Create(stream, _audioSink = null, _audioTrack = 0, looped = false)
  {
    this._ReleaseMedia();
    const host = this._host;
    if (!host.document) throw new Error("Video playback requires a browser document");
    const video = host.document.createElement("video");
    if (typeof video.requestVideoFrameCallback !== "function") throw new Error("Video playback requires requestVideoFrameCallback");
    const generation = this._generation;
    this.video = video;
    this.error = null;
    this.averageColorError = null;
    this.autoplayBlocked = false;
    this._lastFrame = -1;
    this._lastSampleTime = -Infinity;
    video.crossOrigin = "anonymous";
    video.muted = !this._withSound;
    video.playsInline = true;
    video.preload = "auto";
    video.loop = looped;
    const listen = (name, callback) =>
    {
      const handler = () => { if (generation === this._generation) callback(); };
      video.addEventListener(name, handler);
      this._listeners.push([name, handler]);
    };
    listen("ended", () => { this._ClearWatchdog(); this._SetState(State.DONE); });
    listen("error", () => this._Fail(new Error(`Video decode failed (${video.error.code}): ${video.error.message}`)));
    listen("waiting", () => { this._SetState(State.BUFFERING); this._ArmWatchdog(); });
    listen("stalled", () => { this._SetState(State.BUFFERING); this._ArmWatchdog(); });
    listen("playing", () => { this._SetState(State.PLAYING); this._ArmWatchdog(); });
    const onFrame = (now, metadata) =>
    {
      if (generation !== this._generation) return;
      this._frameCallback = null;
      if (metadata.presentedFrames !== this._lastFrame)
      {
        this._lastFrame = metadata.presentedFrames;
        this._serial++;
        this.stats.frames++;
        // Progress moves the watchdog's deadline; the deadline re-arms itself (_onWatchdog), so a frame arms no timer.
        this._progressTime = this._host.performance.now();
        this._ArmWatchdog();
        try
        {
          this.Update();
          this._RequestAverageColor(now, generation);
        }
        catch (error) { this._Fail(error); }
      }
      if (generation === this._generation) this._frameCallback = video.requestVideoFrameCallback(onFrame);
    };
    this._frameCallback = video.requestVideoFrameCallback(onFrame);
    this._objectUrl = host.URL.createObjectURL(new host.Blob([stream]));
    video.src = this._objectUrl;
    video.load();
    this._SetState(State.BUFFERING);
    if (!this._paused) this.Resume();
    return true;
  }

  /**
   * Upload only a new decoded frame; the AL retains storage and ordinary material bindings.
   *
   * @adapted uploads the browser's frame, creating the texture storage itself, and returns a boolean; media events,
   *   not Update, report state and errors, where Carbon's Update polls VideoController for them.
   * @carbon
   * @returns {boolean} False when there is no video, no texture resource, no decoded frame, no valid render context
   *   or the texture could not be created; true otherwise.
   */
  Update()
  {
    const video = this.video, resource = this.bgraTexture;
    if (!video || !resource || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return false;
    const context = this._getRenderContext();
    if (!context || !context.IsValid()) return false;
    let texture = resource.GetTexture();
    if (!texture || texture !== this._texture || resource.GetWidth() !== video.videoWidth || resource.GetHeight() !== video.videoHeight)
    {
      // Carbon VideoPlayer.cpp:167-179 creates/updates its bgraTexture. Browser
      // frames go straight to the AL; no video record is published as an image.
      texture = context.CreateTexture(BitmapDimensions.create__WidthHeightMipCountFormat(
        video.videoWidth, video.videoHeight, 1, PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM
      ), { gpuUsage: Tr2GpuUsage.SHADER_RESOURCE | Tr2GpuUsage.RENDER_TARGET,
        cpuUsage: Tr2CpuUsage.NONE });
      if (!texture) return false;
      resource.ReleaseResources();
      resource.loadedBitmap = null;
      resource.width = video.videoWidth;
      resource.height = video.videoHeight;
      resource.depth = 1;
      resource.arraySize = 1;
      resource.cpuMip = 1;
      resource.format = PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM;
      resource._ownTexture = texture;
      resource.SetTexture(texture);
      resource._isGood = resource._isPrepared = true;
      resource._isLoading = false;
      this._texture = texture;
      this._uploadedSerial = -1;
      if (this.onCreateTextures) this.onCreateTextures(this, video.videoWidth, video.videoHeight);
    }
    if (this._uploadedSerial !== this._serial || this._uploadedSource !== video)
    {
      const result = UpdateVideoTexture(texture, video, context);
      if (result === 0)
      {
        this._uploadedSerial = this._serial;
        this._uploadedSource = video;
      }
    }
    return true;
  }

  /**
   * Starts one asynchronous average-colour sample per interval, in the modes
   * Tr2PlatformInfo.webgl2LightAveraging and webgpuLightAveraging resolve to
   * (the texture's backend reads its own); stale clips never publish
   * colour. Carbon averages each decoded frame as VpxDecoder converts it
   * (VpxDecoder.cpp:255-272); the browser decodes, so the texture's backend
   * takes the average (Tr2TextureAL.RequestAverageColor).
   *
   * Fixes CE-235: Carbon converts every video with fixed BT.601 coefficients,
   * applied with Cb and Cr swapped, before averaging; ours averages colours
   * converted with the video's own tagged colour space, in every mode.
   *
   * @adapted There is no blocking canvas fallback: a backend without an
   *   asynchronous average, or one set to OFF, leaves the colour as it was.
   * @param {number} now Host time, milliseconds.
   * @param {number} generation The clip generation the sample belongs to.
   */
  _RequestAverageColor(now, generation)
  {
    const storage = this.bgraTexture ? this.bgraTexture.GetTexture() : null;
    if (storage !== this._averageTexture)
    {
      this._averageTexture = storage;
      this.averageColorError = null;
    }
    if (this.averageColorError || this._sampleRequest !== null || now - this._lastSampleTime < this._sampleInterval) return;
    this._lastSampleTime = now;
    const modes = Tr2PlatformInfo.resolveLightAveraging(Tr2PlatformInfo.detectWebCodecs(this._host));
    if (modes.webgl2 === Webgl2LightAveraging.OFF && modes.webgpu === WebgpuLightAveraging.OFF) return;
    this._RequestGpuAverageColor(generation, modes);
  }

  /**
   * Asks the texture's backend for an asynchronous average, keeping one
   * result in flight and rejecting results for replaced clips or storage.
   *
   * @param {number} generation The clip generation the sample belongs to.
   * @param {{ webgl2: number, webgpu: number }} modes Each backend's mode (Tr2PlatformInfo.resolveLightAveraging).
   * @returns {boolean} Whether a sample was started.
   */
  _RequestGpuAverageColor(generation, modes)
  {
    const resource = this.bgraTexture, texture = resource ? resource.GetTexture() : null;
    if (!texture) return false;
    const start = this._host.performance.now();
    let promise;
    try { promise = texture.RequestAverageColor(modes, this.video); }
    catch (error) { this.averageColorError = error; return true; }
    if (!promise) return false;
    this.stats.samplingMilliseconds += this._host.performance.now() - start;
    const request = this._sampleRequest = {};
    promise.then(color =>
    {
      if (color && this._sampleRequest === request && generation === this._generation
        && resource === this.bgraTexture && resource.GetTexture() === texture && texture.IsValid())
      {
        resource.SetAverageColor(color[0], color[1], color[2], color[3]);
        this.stats.samples++;
      }
    }).catch(error =>
    {
      if (this._sampleRequest === request && generation === this._generation && texture.IsValid()) this.averageColorError = error;
    }).finally(() => { if (this._sampleRequest === request) this._sampleRequest = null; });
    return true;
  }

  /**
   * Carbon Pause; no media-clock emulation and no decode/readback driven by lights.
   *
   * @adapted pauses the video element and keeps the pause for a later Create, where Carbon pauses its VideoController
   *   only when one exists.
   */
  Pause()
  {
    this._paused = true;
    this._ClearWatchdog();
    if (this.video) this.video.pause();
  }

  /**
   * Carbon Resume; blocked autoplay waits for an explicit host retry after a gesture.
   *
   * @adapted calls the video element's play(), and a blocked autoplay sets autoplayBlocked and INITIAL_BUFFERING.
   */
  Resume()
  {
    this._paused = false;
    const video = this.video, generation = this._generation;
    if (!video) return;
    this.autoplayBlocked = false;
    this._ArmWatchdog();
    Promise.resolve(video.play()).catch(error =>
    {
      if (generation !== this._generation) return;
      if (error.name === "NotAllowedError")
      {
        this.autoplayBlocked = true;
        this._ClearWatchdog();
        this._SetState(State.INITIAL_BUFFERING);
      }
      else this._Fail(error);
    });
  }

  /**
   * Carbon pause query, independent of buffering and autoplay policy.
   *
   * @adapted reports the flag Pause and Resume keep, also without a video, where Carbon asks VideoController and
   *   answers false without one.
   * @carbon
   * @returns {boolean} True after Pause, until Resume.
   */
  IsPaused() { return this._paused; }

  /**
   * is_paused (MAP_PROPERTY_READONLY): Carbon's property over IsPaused, which the macro calls.
   * Carbon: MAP_PROPERTY_READONLY (videoplayer/VideoPlayer_Blue.cpp:53).
   *
   * @implemented
   * @returns {boolean} The result of IsPaused.
   */
  get is_paused()
  {
    return this.IsPaused();
  }
  /**
   * Media playback time in nanoseconds, as Carbon's uint64_t `media_time` (VideoPlayer_Blue.cpp:88-91).
   *
   * @adapted read from the browser's seconds clock and truncated to whole nanoseconds.
   * @carbon
   * @returns {number} The playback time in nanoseconds, or 0 without a video.
   */
  GetMediaTime() { return this.video ? VideoPlayer._secondsToNanoseconds(this.video.currentTime) : 0; }

  /**
   * media_time (MAP_PROPERTY_READONLY): Carbon's property over GetMediaTime, which the macro calls.
   * Carbon: MAP_PROPERTY_READONLY (videoplayer/VideoPlayer_Blue.cpp:88).
   *
   * @implemented
   * @returns {number} The result of GetMediaTime.
   */
  get media_time()
  {
    return this.GetMediaTime();
  }
  /**
   * Total media duration in nanoseconds (VideoPlayer_Blue.cpp:92-95).
   *
   * @adapted read from the browser's duration in seconds; 0 while it is unknown.
   * @carbon
   * @returns {number} The duration in nanoseconds, or 0.
   */
  GetDuration() { return this.video && Number.isFinite(this.video.duration) ? VideoPlayer._secondsToNanoseconds(this.video.duration) : 0; }
  /**
   * Seeks to a time from the video start, in nanoseconds (VideoPlayer_Blue.cpp:65-69).
   *
   * @adapted the browser seeks in seconds and owns presentation scheduling.
   * @param {number} time Seek time in nanoseconds.
   */
  Seek(time) { if (this.video) this.video.currentTime = time / VideoPlayer.NANOSECONDS_PER_SECOND; }
  /**
   * Carbon state; autoplayBlocked and Validate distinguish browser policy from decode failure.
   *
   * @adapted returns the state the media events set, where Carbon asks VideoController.
   * @carbon
   * @returns {number} The current State value.
   */
  GetState() { return this._state; }

  /**
   * state (MAP_PROPERTY_READONLY): Carbon's property over GetState, which the macro calls.
   * Carbon: MAP_PROPERTY_READONLY (videoplayer/VideoPlayer_Blue.cpp:49).
   *
   * @implemented
   * @returns {number} The result of GetState.
   */
  get state()
  {
    return this.GetState();
  }
  /**
   * Media time downloaded from the input stream, in nanoseconds (VideoPlayer_Blue.cpp:96-99).
   *
   * @adapted the end of the browser's last buffered range, in seconds, truncated to whole nanoseconds.
   * @carbon
   * @returns {number} The downloaded media time in nanoseconds, or 0 without a video or buffered range.
   */
  GetDownloadedMediaTime()
  {
    const ranges = this.video ? this.video.buffered : null;
    return ranges && ranges.length ? VideoPlayer._secondsToNanoseconds(ranges.end(ranges.length - 1)) : 0;
  }

  /**
   * downloaded_media_time (MAP_PROPERTY_READONLY): Carbon's property over GetDownloadedMediaTime, which the macro calls.
   * Carbon: MAP_PROPERTY_READONLY (videoplayer/VideoPlayer_Blue.cpp:96).
   *
   * @implemented
   * @returns {number} The result of GetDownloadedMediaTime.
   */
  get downloaded_media_time()
  {
    return this.GetDownloadedMediaTime();
  }

  /** Nanoseconds per second: Carbon's media clock unit (VideoPlayer_Blue.cpp:69,91). */
  static NANOSECONDS_PER_SECOND = 1000000000;

  /**
   * Browser media seconds as Carbon's integer nanoseconds. Ours: the browser clock is seconds.
   * @param {number} seconds Browser media time.
   * @returns {number} Whole nanoseconds.
   */
  static _secondsToNanoseconds(seconds)
  {
    return Math.trunc(seconds * VideoPlayer.NANOSECONDS_PER_SECOND);
  }

  /**
   * Browser metadata; hasAlpha is unknown because HTMLVideoElement does not expose it.
   *
   * Throws Error until the video's dimensions are known.
   *
   * @adapted hasAlpha is null and an unparsed video throws, where Carbon reports 0 or 1 and returns an error result.
   * @param {object} [metadata={}] The object to fill.
   * @returns {{width: number, height: number, hasAlpha: null}} `metadata`, with `width`, `height` and `hasAlpha`
   *   (null) set.
   */
  GetVideoInfo(metadata = {})
  {
    if (!this.video || !this.video.videoWidth) throw new Error("Video information is not yet parsed");
    metadata.width = this.video.videoWidth;
    metadata.height = this.video.videoHeight;
    metadata.hasAlpha = null;
    return metadata;
  }

  /**
   * Explicit Carbon clear, preserving dimensions and GPU storage until the next decoded frame.
   *
   * @adapted also discards any in-flight average-colour sample, as averages arrive asynchronously here.
   */
  ClearTextures()
  {
    const resource = this.bgraTexture;
    if (!resource) return;
    this._sampleRequest = null;
    ClearVideoTexture(resource, this._getRenderContext());
    resource.SetAverageColor(0, 0, 0, 0);
  }

  /**
   * Carbon modification invalidates presentation deduplication without advancing the media clock.
   *
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @carbon
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   * @param {*} [_value=null] The changed member; unused.
   * @returns {boolean} Always true.
   */
  _OnNotifyMember(_value = null) { this._serial++; return true; }

  /**
   * Optional Carbon tick integration; decoded-frame notifications still own presentation timing.
   *
   * @implemented
   * @carbon
   * @param {number} _realTime Real time in Blue ticks; unused.
   * @param {number} _simTime Simulation time in Blue ticks; unused.
   * @param {*} _cookie Registration cookie; unused.
   */
  OnTick(_realTime, _simTime, _cookie) { this.Update(); }

  /**
   * Carbon setter invalidates the upload cache when a target changes.
   *
   * @adapted the public notification door receives the changed texture key to retain one invalidation.
   * @carbon
   * @param {import("../../trinity/resources/texture/TriTextureRes.js").TriTextureRes|null} texture The texture
   *   resource frames are uploaded to; the same resource again changes nothing.
   */
  SetBgraTexture(texture)
  {
    if (texture === this._bgraTexture) return;
    this._sampleRequest = null;
    this._texture = null;
    this._uploadedSource = null;
    this._bgraTexture = texture;
    this.OnModified("_bgraTexture");
  }

  /**
   * Return Carbon's assigned texture resource.
   *
   * @implemented
   * @carbon
   * @returns {import("../../trinity/resources/texture/TriTextureRes.js").TriTextureRes|null} The texture resource, or
   *   null.
   */
  GetBgraTexture() { return this._bgraTexture; }

  /**
   * Carbon Validate exposes the last playback failure to its host.
   *
   * @adapted throws the stored Error itself, where Carbon returns a VideoPlayerResult that Blue raises as
   *   VideoPlayerError.
   * @returns {boolean} True when there is no failure; otherwise throws the stored error.
   */
  Validate() { if (this.error) throw this.error; return true; }

  /**
   * Notify only state transitions, as Carbon VideoPlayer::Update does.
   *
   * @param {number} state The new State value; calls `onStateChange` when it differs from the current one.
   */
  _SetState(state)
  {
    if (state === this._state) return;
    this._state = state;
    if (this.onStateChange) this.onStateChange(this);
  }

  /**
   * Bound stalled/failed clips; the playlist decides whether another clip may be tried.
   *
   * Stores the error, releases the media, returns to UNINITIALIZED and calls `onError`.
   *
   * @param {Error} error The failure.
   */
  _Fail(error)
  {
    this.error = error;
    this._ReleaseMedia();
    this._SetState(State.UNINITIALIZED);
    if (this.onError) this.onError(this);
  }

  /**
   * Arms a single no-progress deadline, suspended while explicitly paused or autoplay-blocked.
   *
   * The deadline calls _Fail after the stall timeout; nothing happens while a deadline is already armed.
   */
  _ArmWatchdog()
  {
    if (this._watchdog !== null || this._paused || this.autoplayBlocked) return;
    this._progressTime = this._host.performance.now();
    this._watchdog = this._host.setTimeout(this._onWatchdog, this._stallTimeout);
  }

  /**
   * The watchdog's deadline: fails once the stall timeout has passed since the last progress, and otherwise waits out
   * the rest of it. Made once, so the deadline makes no closure.
   * @type {() => void}
   */
  _onWatchdog = () =>
  {
    const idle = this._host.performance.now() - this._progressTime;
    if (idle < this._stallTimeout)
    {
      this._watchdog = this._host.setTimeout(this._onWatchdog, this._stallTimeout - idle);
      return;
    }
    this._Fail(new Error("Video presentation stalled"));
  };

  /**
   * Cancel the owned no-progress timer.
   *
   * Leaves no deadline armed.
   */
  _ClearWatchdog()
  {
    if (this._watchdog !== null) this._host.clearTimeout(this._watchdog);
    this._watchdog = null;
  }

  /**
   * C++ destructor adaptation: cancel callbacks before clearing the source and owned URL.
   *
   * Advances the clip generation so late callbacks are ignored, clears the watchdog and any pending sample, detaches
   * the video's listeners and frame callback, unloads it, and revokes the object URL.
   */
  _ReleaseMedia()
  {
    this._generation++;
    this._ClearWatchdog();
    this._sampleRequest = null;
    if (this.video)
    {
      this._uploadedSource = null;
      if (this._frameCallback !== null) this.video.cancelVideoFrameCallback(this._frameCallback);
      for (const [name, handler] of this._listeners) this.video.removeEventListener(name, handler);
      this.video.pause();
      this.video.removeAttribute("src");
      this.video.load();
    }
    this._listeners.length = 0;
    this._frameCallback = null;
    this.video = null;
    if (this._objectUrl !== null) this._host.URL.revokeObjectURL(this._objectUrl);
    this._objectUrl = null;
  }

  /**
   * Explicit destructor for the shared resource owner; individual billboards never call it.
   *
   * Carbon: ~VideoPlayer (videoplayer/VideoPlayer.cpp:92-101).
   * @adapted Preserves browser media cancellation and callback cleanup in place of native decoder ownership.
   */
  _Destructor()
  {
    this._ReleaseMedia();
    this.bgraTexture = null;
    this.onStateChange = this.onError = this.onCreateTextures = null;
    this._state = State.UNINITIALIZED;
  }
}


meta.decorateField(VideoPlayer, "is_paused", type.boolean);
meta.decorateField(VideoPlayer, "media_time", type.uint64);
meta.decorateField(VideoPlayer, "downloaded_media_time", type.uint64);
meta.decorateField(VideoPlayer, "state", type.int32);
be.define({
  name: "VideoPlayer",
  // VideoPlayer.h:20: the C++ base list, in Carbon's order.
  inherit: [ INotify, IBlueEvents ],
  members: [
    [ be.METHOD, "pause", be.WRAP, "Pause" ],
    [ be.METHOD, "resume", be.WRAP, "Resume" ],
    [ be.PROP_RO, "is_paused" ],
    [ be.PROP_RO, "media_time" ],
    [ be.PROP_RO, "downloaded_media_time" ],
    [ be.METHOD, "get_video_info", be.WRAP, "GetVideoInfo" ],
    [ be.METHOD, "clear_textures", be.WRAP, "ClearTextures" ],
    [ be.METHOD, "seek", be.WRAP, "Seek" ],
    [ be.PROP_RO, "state" ],
    [ be.METHOD, "validate", be.WRAP, "Validate" ]
  ]
})(VideoPlayer);
