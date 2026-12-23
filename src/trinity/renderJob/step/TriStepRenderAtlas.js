// Source: trinity/trinity/RenderJob/TriStepRenderAtlas.h
import { exposure as be } from "#be";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { TriRenderStep } from "./TriRenderStep.js";
import { vec2 } from "#math/vec2";
import { vec4 } from "#math/vec4";

/**
 * A render step that draws a texture atlas for inspection, focused on one entry.
 *
 * No own teardown hook: Carbon's destructor (RenderJob/TriStepRenderAtlas.cpp:20-23) unregisters
 * "simpleOutColour", whose registration in the constructor (cpp:15) is unported.
 */
@be.define({
  notOwned: [
    "focus",
    "atlas"
  ],
  name: "TriStepRenderAtlas",
  // TriStepRenderAtlas.h:15-16: the C++ base list, in Carbon's order.
  inherit: [ TriRenderStep ],
  interfaces: [ TriRenderStep ],
  members: [
    [ be.ATTR, "atlas", be.READWRITE ],
    [ be.ATTR, "focus", be.READWRITE ],
    [ be.ATTR, "tlTexCoord", be.READWRITE ],
    [ be.ATTR, "brTexCoord", be.READWRITE ],
    [ be.ATTR, "showFree", be.READWRITE ],
    [ be.ATTR, "showUsed", be.READWRITE ],
    [ be.ATTR, "borderColour", be.READWRITE ],
    [ be.ATTR, "focusColour", be.READWRITE ],
    [ be.ATTR, "freeColour", be.READWRITE ],
    [ be.METHOD, "__init__", be.WRAP_OPTIONAL_ARGS, 2 ]
  ],
  chainTo: TriRenderStep
})
export class TriStepRenderAtlas extends TriRenderStep
{

  /** m_focus (Tr2AtlasTexture*) [READWRITE] */
  @type.object.ref("Tr2AtlasTexture")
  focus = null;

  /** m_atlas (Tr2TextureAtlas*) [READWRITE] */
  @type.object.ref("Tr2TextureAtlas")
  atlas = null;

  /** m_focusColour (Vector4) [READWRITE] */
  @type.vec4
  focusColour = vec4.fromValues(1, 0, 1, 1);

  /** m_borderColour (Vector4) [READWRITE] */
  @type.vec4
  borderColour = vec4.fromValues(1, 1, 0, 1);

  /** m_freeColour (Vector4) [READWRITE] */
  @type.vec4
  freeColour = vec4.fromValues(0, 0.5, 0, 1);

  /** m_brTexCoord (Vector2) [READWRITE] */
  @type.vec2
  brTexCoord = vec2.fromValues(1, 1);

  /** m_showFree (bool) [READWRITE] */
  @type.boolean
  showFree = false;

  /** m_showUsed (bool) [READWRITE] */
  @type.boolean
  showUsed = true;

  /** m_tlTexCoord (Vector2) [READWRITE] */
  @type.vec2
  tlTexCoord = vec2.create();

  /**
   * Carbon method __init__ -> py__init__ (MAP_METHOD_AND_WRAP_OPTIONAL_ARGS);
   *  the donor body is exactly the two setter calls (TriStepRenderAtlas.cpp:29).
   *
   * @implemented
   * @param {Tr2TextureAtlas|null} [atlas] The atlas the step draws.
   * @param {Tr2AtlasTexture|null} [focus] The highlighted atlas entry.
   */
  __init__(atlas = null, focus = null)
  {
    this.SetAtlas(atlas);
    this.SetFocus(focus);
  }

  /**
   * Carbon SetAtlas (TriStepRenderAtlas.cpp:104): selects the atlas the step draws.
   *
   * @implemented
   * @param {Tr2TextureAtlas|null} atlas The atlas the step draws.
   * @carbon
   */
  SetAtlas(atlas)
  {
    this.atlas = atlas;
  }

  /**
   * Carbon SetFocus (TriStepRenderAtlas.cpp:109): the highlighted atlas entry.
   *
   * @implemented
   * @param {Tr2AtlasTexture|null} texture The highlighted atlas entry.
   * @carbon
   */
  SetFocus(texture)
  {
    this.focus = texture;
  }

  /**
   * Draws the bound texture atlas for inspection. Not ported: Carbon draws it
   * itself from Tr2TextureAtlas's free and used areas, which are unported.
   *
   * @notImplemented
   * @param {number} _realTime Real time in Blue ticks; unused.
   * @param {number} _simTime Simulation time in Blue ticks; unused.
   * @param {object} _renderContext The render context; unused.
   * @returns {number} RS_OK when no atlas is set; with one set it throws.
   * @carbon
   */
  Execute(_realTime, _simTime, _renderContext)
  {
    if (this.atlas) throw new Error("TriStepRenderAtlas.Execute is not ported yet; it needs Tr2TextureAtlas GetFreeAreas/GetUsedAreas/GetMargin.");
    return TriRenderStep.Result.RS_OK;
  }

}
