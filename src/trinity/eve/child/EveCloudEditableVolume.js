import { BeClasses } from "#exposure/registry";
// Source: trinity/trinity/Eve/SpaceObject/Children/EveCloudEditableVolume.h
// Source: trinity/trinity/Eve/SpaceObject/Children/EveCloudEditableVolume.cpp
// Source: trinity/trinity/Eve/SpaceObject/Children/EveCloudEditableVolume_Blue.cpp
import { exposure as be } from "#be";
// Hand-maintained after promotion from generated intake.
import { type } from "#schema";
import { BlueList, BlueOS, IInitialize, INotify, IListNotify } from "#blue";
import { BLUELISTEVENT } from "#consts/blue";
import { PixelFormat } from "#consts/render-context";
import { num } from "#math/num";
import { TriTextureRes } from "#trinity/resources/texture";
import { Tr2HostBitmap } from "../../core/Tr2HostBitmap.js";
import { EveCloudVolumeBall } from "./EveCloudVolumeBall.js";
import { ITr2DebugRenderer2 } from "../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../../blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../../blue/interfaces/Tr2DebugObjectReference.js";
import { TriCurveSet } from "../../curves/TriCurveSet.js";

const MAX_FRAMES = 4;
const Status = Object.freeze({ Working: 0, StopRequested: 1, DataReady: 2, Aborted: 3 });

/** Holds the editable voxel dimensions, bitmap and texture backing, control balls, and curve sets used to author a cloud volume. */
@be.define({
  name: "EveCloudEditableVolume",
  // EveCloudEditableVolume.h:56-59: the C++ base list, in Carbon's order.
  inherit: [ IInitialize, INotify, IListNotify ],
  // EveCloudEditableVolume_Blue.cpp:25-41, in Carbon's order.
  interfaces: [ IListNotify, IInitialize, INotify ],
  members: [
    [ be.ATTR, "texture", be.READ ],
    [ be.ATTR, "bitmap", be.READ ],
    [ be.ATTR, "balls", be.READ | be.PERSIST ],
    [ be.ATTR, "width", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "height", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "depth", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "renderDebugInfo", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "animated", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "curveSets", be.READ | be.PERSIST ],
    [ be.METHOD, "OnVolumeModified", be.WRAP ],
    [ be.METHOD, "Rasterize", be.WRAP ]
  ]
})
export class EveCloudEditableVolume extends IInitialize
{

  /** m_curveSets (PTriCurveSetVector) [READ, PERSIST] */
  @type.list("TriCurveSet")
  curveSets = new BlueList();

  /** m_animated (bool) [READWRITE, PERSIST, NOTIFY] */


  @type.boolean
  animated = false;

  /** m_balls (PEveCloudVolumeBallVector) [READ, PERSIST] */
  @type.list("EveCloudVolumeBall")
  balls = new BlueList();

  /** m_bitmap (Tr2HostBitmapPtr) [READ] */
  @type.object.ref("Tr2HostBitmap")
  bitmap = new Tr2HostBitmap();

  /** m_texture (TriTextureResPtr) [READ] */
  @type.object.ref("TriTextureRes")
  texture = new TriTextureRes();

  /** m_depth (uint32_t) [READWRITE, PERSIST, NOTIFY] */


  @type.uint32
  depth = 64;

  /** m_height (uint32_t) [READWRITE, PERSIST, NOTIFY] */


  @type.uint32
  height = 64;

  /** m_width (uint32_t) [READWRITE, PERSIST, NOTIFY] */


  @type.uint32
  width = 64;

  /** m_renderDebugInfo (bool) [READWRITE, PERSIST] */
  @type.boolean
  renderDebugInfo = false;

  /** @carbon */
  _thread = null;

  /** The timeout that runs the next rasterization step of _thread, or null. */
  _timer = null;

  /** @carbon */
  _currentParams = null;

  /** @carbon */
  _volumeDirty = false;

  /** @carbon */
  _updating = false;

  /**
   * Installs the native single observer on the owned ball list (cpp:35-51).
   */
  constructor()
  {
    super();
    this.balls.SetNotify(this);
  }

  /**
   * Cancels pending computation; shared bitmap and texture references remain usable.
   *
   * Carbon: ~EveCloudEditableVolume (trinity/trinity/Eve/SpaceObject/Children/EveCloudEditableVolume.cpp:54-62).
   * @adapted Timer/generator cancellation replaces joining a native thread; graph dispatch retains the existing teardown.
   */
  _Destructor()
  {
    clearTimeout(this._timer);
    this._timer = null;
    if (this._currentParams) this._currentParams.status = Status.StopRequested;
    if (this._thread) this._thread.return();
    this._thread = null;
  }

  /**
   * Begins the initial volume snapshot (cpp:64-68).
   *
   * @returns {boolean} Always true.
   * @implemented
   * @carbon
   */
  Initialize()
  {
    this.OnVolumeModified();
    return true;
  }

  /**
   * Any notified volume property schedules regeneration (cpp:70-74).
   *
   * @param {*} _names The changed member; unused, any change schedules regeneration.
   * @returns {boolean} Always true.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(_names)
  {
    this.OnVolumeModified();
    return true;
  }

  /**
   * Joins and publishes the current snapshot, then starts a dirty successor.
   *
   * @returns {Tr2HostBitmap} The published bitmap.
   * @adapted JavaScript cannot synchronously join a browser thread, so the
   *   pending iterator is drained here. Like native cpp:76-97 this explicit call
   *   can block, and returns the current snapshot without waiting for a successor.
   */
  Rasterize()
  {
    this.OnVolumeModified();
    if (this._thread)
    {
      clearTimeout(this._timer);
      this._timer = null;
      while (!this._thread.next().done) { /* Explicit synchronous native join. */ }
      this._thread = null;
      this._PublishRasterization();
    }
    return this.bitmap;
  }

  /**
   * Publishes completed work before advancing curves (cpp:99-117).
   * Native status remains DataReady after publication: subsequent Updates
   * republish the bitmap until a new job changes that status.
   *
   * @param {number} time The time the curve sets are updated to, for both clocks.
   * @implemented
   * @carbon
   */
  Update(time)
  {
    if (this._currentParams !== null && this._currentParams.status === Status.DataReady)
    {
      this._thread = null;
      this._PublishRasterization();
    }
    // Carbon's Update( Be::Time, Be::Time ) overload (EveCloudEditableVolume.cpp:115).
    const curveSets = this.curveSets;
    for (let i = 0; i < curveSets.length; i++)
    {
      const curves = curveSets[i];
      curves.Update__RealTimeSimTime(time, time);
    }
  }

  /**
   * Preserves native loading/unloading owner assignment and regeneration (cpp:119-170).
   *
   * @param {number} event BLUELISTEVENT bits describing the change.
   * @param {number} _key List key of the change; unused.
   * @param {number} _key2 Second list key of the change; unused.
   * @param {*} value The inserted or removed ball.
   * @param {BlueList} _list The list that changed; unused, only balls is observed.
   * @adapted JavaScript WeakRef stores the native BlueWeakRef owner.
   *   Carbon declaration: EveCloudEditableVolume::OnListModified (trinity/trinity/Eve/SpaceObject/Children/EveCloudEditableVolume.h:77).
   * @carbon
   */
  OnListModified(event, _key, _key2, value, _list)
  {
    // WeakRef represents BlueWeakRef; list events remain the native contract.
    switch (event & BLUELISTEVENT.BELIST_EVENTMASK)
    {
      case BLUELISTEVENT.BELIST_INSERTED:
        if (event & BLUELISTEVENT.BELIST_LOADING) return;
        {
          const ball = BeClasses.DynamicCast(value, EveCloudVolumeBall);
          if (ball) ball._owner = new WeakRef(this);
        }
        this.OnVolumeModified();
        break;
      case BLUELISTEVENT.BELIST_REMOVED:
        if (event & BLUELISTEVENT.BELIST_UNLOADING) return;
        {
          const ball = BeClasses.DynamicCast(value, EveCloudVolumeBall);
          if (ball) ball._owner = null;
        }
        this.OnVolumeModified();
        break;
      case BLUELISTEVENT.BELIST_LOADFINISHED:
        {
          const balls = this.balls;
          for (let i = 0; i < balls.length; i++)
          {
            const ball = balls[i];
            ball._owner = new WeakRef(this);
          }
        }
        break;
      case BLUELISTEVENT.BELIST_UNLOADSTART:
        {
          const balls = this.balls;
          for (let i = 0; i < balls.length; i++)
          {
            const ball = balls[i];
            ball._owner = null;
          }
        }
        break;
    }
  }

  /**
   * Snapshots balls, sampling four curve frames for animated volumes (cpp:172-230).
   *
   * @adapted portable JavaScript has no CcpThread or synchronous thread join.
   *   A resumable iterator preserves the job/publication boundary and runs in
   *   short event-loop slices. This is cooperative CPU work, not parallel work.
   *   Curve sampling and snapshot allocation remain synchronous, as in Carbon.
   */
  OnVolumeModified()
  {
    if (this._updating) return;
    if (this._thread)
    {
      this._volumeDirty = true;
      return;
    }
    this._volumeDirty = false;
    this._updating = true;
    try
    {
      const params = {
        width: this.width, height: this.height, depth: this.depth,
        pixels: new Uint8Array(this.width * this.height * this.depth * 4), // alloc: new native rasterization snapshot
        balls: [], status: Status.Working
      };
      this._currentParams = params;
      for (let frame = 0; frame < (this.animated ? MAX_FRAMES : 1); frame++)
      {
        if (this.animated)
        {
          const curveSets = this.curveSets;
          for (let i = 0; i < curveSets.length; i++)
          {
            const curves = curveSets[i];
            const resume = curves.IsPlaying(), time = curves.GetScaledTime();
            curves.Stop();
            curves.Play();
            curves.Update(0);
            curves.Update(Math.fround(frame / (MAX_FRAMES - 1)));
            if (resume) curves.PlayFrom(time);
          }
        }
        params.balls.push(Array.from(this.balls, ball => ({
          position: Array.from(ball.position), radius: ball.radius,
          selfIllumination: Array.from(ball.selfIllumination),
          opacity: ball.opacity, falloff: ball.falloff
        })));
      }
      this._thread = this.animated
        ? EveCloudEditableVolume.threadProcAnimated(params)
        : EveCloudEditableVolume.threadProc(params);
      this._timer = setTimeout(() => this._RunRasterization(), 0);
    }
    finally
    {
      this._updating = false;
    }
  }

  /**
   * Returns the owned texture, whose bitmap is adopted at publication (cpp:357-360).
   *
   * @returns {TriTextureRes} The owned texture.
   * @implemented
   * @carbon
   */
  GetTexture()
  {
    return this.texture;
  }

  /**
   * Runs bounded CPU slices without moving the native publication point into the job.
   */
  _RunRasterization()
  {
    this._timer = null;
    if (!this._thread) return;
    const deadline = BlueOS.monotonic() + 4;
    do
    {
      if (this._thread.next().done) return;
    }
    while (BlueOS.monotonic() < deadline);
    this._timer = setTimeout(() => this._RunRasterization(), 0);
  }

  /**
   * Shared native publication body from Rasterize/Update (cpp:88, :107); CreateFromHostBitmap makes the texture.
   */
  _PublishRasterization()
  {
    const params = this._currentParams;
    if (params.status !== Status.DataReady) return;
    this.bitmap.CreateVolume(params.width, params.height, params.depth, 1, PixelFormat.PIXEL_FORMAT_B8G8R8A8_UNORM);
    if (this.bitmap.GetRawDataSize()) this.bitmap.GetRawData().set(params.pixels);
    this.texture.CreateFromHostBitmap(this.bitmap);
    if (this._volumeDirty) this.OnVolumeModified();
  }

  /**
   * Carbon EveCloudEditableVolume::GetDebugOptions (cpp:362-365).
   *
   * @implemented
   * @param {Set<string>} options The caller-owned option set.
   * @carbon
   */
  GetDebugOptions(options)
  {
    options.add("Cloud Balls");
  }

  /**
   * Carbon `EveCloudEditableVolume::RenderDebugInfo( ITr2DebugRenderer2&,
   * const Matrix& worldTransform )` (cpp:367-382): with "Cloud Balls", every
   * ball twice under the world transform at its position and radius -
   * wireframe, then solid with a zero colour. Each ball is its own owner.
   * Carbon declares minBounds/maxBounds here and never uses them.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer
   * @param {mat4} worldTransform
   * @carbon
   */
  RenderDebugInfo(renderer, worldTransform)
  {
    if (renderer.HasOption(this, "Cloud Balls"))
    {
      const color = 0x888888ff;

      const balls = this.balls;
      for (let i = 0; i < balls.length; i++)
      {
        const ball = balls[i];
        renderer.DrawSphere__TransformCenterRadius(
          Tr2DebugObjectReference.create__Object(ball),
          worldTransform,
          ball.position,
          ball.radius,
          16,
          ITr2DebugRenderer2.Effect.Wireframe,
          Tr2DebugColor.create__Uint32(color));
        renderer.DrawSphere__TransformCenterRadius(
          Tr2DebugObjectReference.create__Object(ball),
          worldTransform,
          ball.position,
          ball.radius,
          16,
          ITr2DebugRenderer2.Effect.Solid,
          Tr2DebugColor.create__Uint32(0));
      }
    }
  }

  /**
   * Carbon `EveCloudEditableVolume::RenderDebugInfo( const Matrix& world,
   * Tr2RenderContext& )` (cpp:338-355), split from the renderer overload per
   * the overload rule. Under m_renderDebugInfo it draws a half-scaled oriented
   * box and one sphere per ball through Carbon's immediate-mode
   * Tr2Renderer::DrawOrientedBox / Tr2Renderer::DrawSphere, which have no
   * JavaScript port.
   *
   * @notImplemented not yet ported: under m_renderDebugInfo, draws Tr2Renderer::DrawOrientedBox( ScalingMatrix( 0.5,
   *   0.5, 0.5 ) * world, 0xffff0000 ), then for each ball Tr2Renderer::DrawSphere at TransformCoord( m_position, world
   *   ) with radius m_radius * world._11, 10 segments and colour ( uint32_t( m_opacity * 255 ) << 24 ) |
   *   m_selfIllumination
   * @param {mat4} _world
   * @param {Tr2RenderContext} _renderContext
   * @carbon
   */
  RenderDebugInfo__RenderContext(_world, _renderContext)
  {
    throw new Error("EveCloudEditableVolume.RenderDebugInfo__RenderContext requires Tr2Renderer::DrawOrientedBox and Tr2Renderer::DrawSphere, which are not ported.");
  }

  /**
   * Native worker entry (cpp:232-237); iterator suspension replaces its OS thread.
   *
   * @param {object} params The rasterization job: dimensions, balls, pixels and status.
   * @yields {undefined} Nothing; each yield is a scheduling point. The generator returns 0.
   * @adapted no OS threads here: a generator's yields replace the worker thread.
   * @carbon
   */
  static *threadProc(params)
  {
    yield* EveCloudEditableVolume.rasterizeBalls(params);
    return 0;
  }

  /**
   * Native animated worker entry (cpp:239-243); iterator suspension replaces its OS thread.
   *
   * @param {object} params The rasterization job: dimensions, balls per frame, pixels and status.
   * @yields {undefined} Nothing; each yield is a scheduling point. The generator returns 0.
   * @adapted no OS threads here: a generator's yields replace the worker thread.
   * @carbon
   */
  static *threadProcAnimated(params)
  {
    yield* EveCloudEditableVolume.rasterizeBallsAnimated(params);
    return 0;
  }

  /**
   * Native cpp:244-267; yields between rows and conversion blocks for portable scheduling.
   *
   * @param {object} params The rasterization job; its pixels receive the gamma-encoded result.
   * @yields {undefined} Nothing; each yield is a scheduling point.
   * @adapted no OS threads here: yields between balls and pixel blocks replace the worker thread.
   * @carbon
   */
  static *rasterizeBalls(params)
  {
    const pixels = new Float32Array(params.pixels.length); // alloc: native floating-point accumulation
    const list = params.balls[0];
    for (let i = 0; i < list.length; i++)
    {
      const ball = list[i];
      yield* EveCloudEditableVolume.rasterizeBall(ball, params, pixels);
      if (params.status !== Status.Working) { params.status = Status.Aborted; return; }
    }
    for (let index = 0; index < pixels.length; index++)
    {
      params.pixels[index] = Math.min(Math.max(num.linearToGammaCarbon(pixels[index]) * 255, 0), 255);
      if ((index & 16383) === 16383) yield;
    }
    params.status = Status.DataReady;
  }

  /**
   * Native cpp:270-294 packs four opacity frames into R,G,B,A; yields replace worker execution.
   *
   * @param {object} params The rasterization job; its pixels receive four opacity frames in the color channels.
   * @yields {undefined} Nothing; each yield is a scheduling point.
   * @adapted no OS threads here: yields between balls and pixel blocks replace the worker thread.
   * @carbon
   */
  static *rasterizeBallsAnimated(params)
  {
    const pixels = new Float32Array(params.pixels.length); // alloc: native reusable frame accumulation
    const channels = [2, 1, 0, 3];
    for (let frame = 0; frame < MAX_FRAMES; frame++)
    {
      pixels.fill(0);
      const list = params.balls[frame];
      for (let i = 0; i < list.length; i++)
      {
        const ball = list[i];
        yield* EveCloudEditableVolume.rasterizeBall(ball, params, pixels);
        if (params.status !== Status.Working) { params.status = Status.Aborted; return; }
      }
      for (let index = 0; index < pixels.length; index += 4)
      {
        params.pixels[index + channels[frame]] = Math.min(Math.max(num.linearToGammaCarbon(pixels[index + 3]) * 255, 0), 255);
        if ((index & 16383) === 16380) yield;
      }
    }
    params.status = Status.DataReady;
  }

  /**
   * Native cpp:297-337 accumulates BGRA illumination/opacity over truncated bounds.
   *
   * @param {EveCloudVolumeBall} ball The ball to rasterize.
   * @param {object} params The rasterization job; supplies the dimensions and status.
   * @param {Float32Array} pixels Accumulates the ball's BGRA illumination and opacity.
   * @yields {undefined} Nothing; each yield is a scheduling point.
   * @adapted row yields permit cooperative cancellation; the existing gamma
   *   helpers and arithmetic use JavaScript intermediates while accumulated
   *   channels round to float32; native floating-point byte identity is not claimed.
   * @carbon
   */
  static *rasterizeBall(ball, params, pixels)
  {
    const red = num.gammaToLinearCarbon(ball.selfIllumination[0]);
    const green = num.gammaToLinearCarbon(ball.selfIllumination[1]);
    const blue = num.gammaToLinearCarbon(ball.selfIllumination[2]);
    const dimensions = [params.width, params.height, params.depth];
    const minimum = dimensions.map((size, axis) => Math.max(Math.trunc((ball.position[axis] + 0.5 - ball.radius) * size), 0));
    const maximum = dimensions.map((size, axis) => Math.min(Math.trunc((ball.position[axis] + 0.5 + ball.radius) * size), size - 1));
    const f = Math.fround;
    for (let z = minimum[2]; z <= maximum[2]; z++)
    {
      const dz = f(f(z / params.depth) - 0.5 - ball.position[2]);
      for (let y = minimum[1]; y <= maximum[1]; y++)
      {
        if (params.status === Status.StopRequested) return;
        const dy = f(f(y / params.height) - 0.5 - ball.position[1]);
        for (let x = minimum[0]; x <= maximum[0]; x++)
        {
          const dx = f(f(x / params.width) - 0.5 - ball.position[0]);
          const quotient = f(f(Math.sqrt(f(f(f(dx * dx) + f(dy * dy)) + f(dz * dz)))) / ball.radius);
          // std::min(1.f, NaN) returns its first operand; Math.min would poison the voxel.
          const distance = quotient < 1 ? quotient : 1;
          const alpha = f(Math.pow(f(1 - distance), ball.falloff));
          const offset = (x + y * params.width + z * params.width * params.height) * 4;
          pixels[offset] += blue * alpha;
          pixels[offset + 1] += green * alpha;
          pixels[offset + 2] += red * alpha;
          pixels[offset + 3] += alpha * ball.opacity;
        }
        yield;
      }
    }
  }

}

