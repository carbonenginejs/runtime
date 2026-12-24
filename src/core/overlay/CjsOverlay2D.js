// NON-CARBON EXTENSION standing in for Trinity's own 2D UI layer. Carbon draws
// UI through Tr2Sprite2dScene into the same render target after the 3D scene;
// in a browser a 2D canvas composited over the 3D canvas gives the same layer,
// with fast native lines and text, without porting the sprite and font stack.
// ccpwgl's Tw2Device owned the same thing as its canvas2d (Tw2Device.js:717-778,
// 1043-1050, 1108-1111): sized with the 3D canvas, cleared each frame.
//
// Input is not this class's job: attach the input manager to this canvas (it
// is on top, so it receives the pointer) and let its consumers route.
import { BeClasses } from "#exposure/registry";
import { meta } from "#schema";
import { blue, IBlueEvents } from "#blue";

/**
 * A 2D canvas pinned over a 3D canvas: same backing size, same CSS box,
 * cleared and redrawn on every Blue pump, and removed with its view.
 */
export class CjsOverlay2D extends IBlueEvents
{
  /** The overlay's own 2D canvas, inserted directly after the 3D canvas. */
  canvas = null;

  /** Its 2D rendering context. */
  context = null;

  /** Whether each frame starts from a cleared canvas, as ccpwgl's autoClearCanvas2dPerFrame. */
  autoClear = true;

  /** The 3D canvas it follows. */
  _target = null;

  /**
   * Draw callbacks, called in order each frame with (context, overlay). AddDrawer and RemoveDrawer replace the list
   * rather than change it, so a drawer that removes one leaves the frame's list as it was.
   */
  _drawers = [];

  /** The CSS box last given to the overlay, in pixels: NaN until the first Sync. */
  _left = NaN;

  /** See _left. */
  _top = NaN;

  /** See _left. */
  _width = NaN;

  /** See _left. */
  _height = NaN;

  /** The host ResizeObserver, when the platform has one. */
  _observer = null;

  /** Whether this overlay is registered for Blue ticks. */
  _ticking = false;

  /**
   * Creates the overlay canvas beside the 3D canvas.
   *
   * It registers for Blue ticks, so it draws after whatever registered
   * earlier, the device's render included: create it after the device.
   *
   * @param {object} options
   * @param {HTMLCanvasElement} options.canvas The 3D canvas to overlay.
   * @param {Document} [options.document] Document that owns it.
   * @param {boolean} [options.tick=true] Draw on every Blue pump; false leaves Render to the caller.
   */
  constructor({ canvas, document = canvas.ownerDocument, tick = true })
  {
    super();
    this._target = canvas;
    const overlay = this.canvas = document.createElement("canvas");
    overlay.className = "cjs-overlay-2d";
    overlay.tabIndex = 0;
    Object.assign(overlay.style, { position: "absolute", touchAction: "none", outline: "none" });
    canvas.insertAdjacentElement("afterend", overlay);
    this.context = overlay.getContext("2d");
    const Observer = document.defaultView.ResizeObserver;
    if (Observer)
    {
      this._observer = new Observer(() => this.Sync());
      this._observer.observe(canvas);
    }
    this.Sync();
    if (tick)
    {
      blue.os.RegisterForTicks(this, "CjsOverlay2D");
      this._ticking = true;
    }
  }

  /**
   * Matches the 3D canvas: backing-store size (so pointer and drawing
   * coordinates are the same pixels) and CSS box. Also called every frame,
   * because changing a canvas's width/height attributes fires no resize.
   *
   * @returns {boolean} Whether the backing size changed (which also clears it).
   */
  Sync()
  {
    const target = this._target, overlay = this.canvas, style = overlay.style;
    let resized = false;
    if (overlay.width !== target.width) { overlay.width = target.width; resized = true; }
    if (overlay.height !== target.height) { overlay.height = target.height; resized = true; }
    // Strings are written only for a value that changed.
    const left = target.offsetLeft + target.clientLeft, top = target.offsetTop + target.clientTop;
    const width = target.clientWidth, height = target.clientHeight;
    if (left !== this._left) { this._left = left; style.left = `${left}px`; }
    if (top !== this._top) { this._top = top; style.top = `${top}px`; }
    if (width !== this._width) { this._width = width; style.width = `${width}px`; }
    if (height !== this._height) { this._height = height; style.height = `${height}px`; }
    return resized;
  }

  /**
   * Adds a draw callback, called each frame with (context, overlay).
   *
   * @param {Function} draw Draw callback.
   * @returns {Function} The callback, for RemoveDrawer.
   */
  AddDrawer(draw)
  {
    if (typeof draw !== "function") throw new TypeError("CjsOverlay2D drawers are functions.");
    this._drawers = [ ...this._drawers, draw ];
    return draw;
  }

  /**
   * Removes a draw callback.
   *
   * @param {Function} draw Draw callback.
   * @returns {boolean} Whether it was registered.
   */
  RemoveDrawer(draw)
  {
    const index = this._drawers.indexOf(draw);
    if (index < 0) return false;
    const drawers = this._drawers.slice();
    drawers.splice(index, 1);
    this._drawers = drawers;
    return true;
  }

  /**
   * Follows the 3D canvas, clears, then runs every drawer in order.
   *
   * Clears only when `autoClear` is set and Sync did not resize the canvas, as a resize already clears it. Each drawer
   * is called with the context and this overlay.
   */
  Render()
  {
    const resized = this.Sync();
    if (this.autoClear && !resized) this.context.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const drawers = this._drawers;
    for (let i = 0; i < drawers.length; i++) drawers[i](this.context, this);
  }

  /**
   * IBlueEvents: one Blue pump, after the device's 3D render.
   *
   * Calls Render.
   *
   * @param {number} _realTime Real time in Blue ticks; unused.
   * @param {number} _simTime Simulation time in Blue ticks; unused.
   * @param {*} _cookie Registration cookie; unused.
   */
  OnTick(_realTime, _simTime, _cookie)
  {
    this.Render();
  }

  /**
   * Ends this object, once: its OnDestruct, then its destructors.
   *
   * Thin public entry; this class does not extend the graph root.
   *
   * @param {*} [options] Handed to OnDestruct unchanged.
   * @returns {boolean} True if it ran; false on a second call.
   */
  Destruct(options)
  {
    return BeClasses.graph.desMan._End(this, options);
  }

  /**
   * Stops ticking and observing, and removes the canvas.
   *
   * Preserves this browser/wrapper owner's existing cleanup through graph lifetime dispatch.
   */
  OnDestruct()
  {
    if (this._ticking) blue.os.UnregisterForTicks(this, "CjsOverlay2D");
    this._ticking = false;
    if (this._observer !== null) this._observer.disconnect();
    this._observer = null;
    this._drawers = [];
    this.canvas.remove();
  }
}

meta.define(CjsOverlay2D, {
  name: "CjsOverlay2D",
  interfaces: [ IBlueEvents ]
});
