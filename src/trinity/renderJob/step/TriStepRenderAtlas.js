// Source: trinity/trinity/RenderJob/TriStepRenderAtlas.h
import { exposure as be } from "#be";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { TriRenderStep } from "./TriRenderStep.js";
import { vec2 } from "#math/vec2";
import { vec4 } from "#math/vec4";
import { Tr2Effect } from "../../shader/Tr2Effect.js";
import { Tr2Renderer } from "../../core/Tr2Renderer.js";
import { Tr2VariableStore } from "../../core/variable/Tr2VariableStore.js";
import { TriVariableContentType } from "../../generated/trinityCore/enums.js";

/**
 * A render step that draws a texture atlas for inspection, focused on one entry.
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
    [ be.ATTR, "freeColour", be.READWRITE ]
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

  /** m_simpleOutColourHandle: the "simpleOutColour" global the area effect reads its colour from. */
  _simpleOutColourHandle = null;

  /** m_areaEffect: the effect each area quad is drawn with. */
  _areaEffect = null;

  /**
   * Registers the "simpleOutColour" global and creates the area effect on UI/Simple.fx
   * (RenderJob/TriStepRenderAtlas.cpp:12-18).
   *
   * @implemented
   */
  constructor()
  {
    super();
    this._simpleOutColourHandle = Tr2VariableStore.globalStore().RegisterVariableInternal("simpleOutColour", TriVariableContentType.TRIVARIABLE_FLOAT4, [ 0, 0, 0, 0 ]);
    this._areaEffect = new Tr2Effect();
    this._areaEffect.SetEffectPathName("res:/Graphics/Effect/UI/Simple.fx");
  }

  /**
   * Unregisters the "simpleOutColour" global.
   *
   * Carbon: ~TriStepRenderAtlas (trinity/trinity/RenderJob/TriStepRenderAtlas.cpp:20-23).
   *
   * @implemented
   */
  _Destructor()
  {
    Tr2VariableStore.globalStore().UnregisterVariable("simpleOutColour");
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
   * Draws the bound texture atlas for inspection: under showFree each free area as a darkened border quad and an inset
   * quad, under showUsed each used area as four border quads, the focus texture's pulsed in the focus colour, all as
   * screen quads with the area effect (RenderJob/TriStepRenderAtlas.cpp:35-102).
   *
   * @implemented
   * @param {number} _realTime Real time in Blue ticks; unused, as in Carbon.
   * @param {number} _simTime Simulation time in Blue ticks; unused, as in Carbon.
   * @param {object} renderContext The render context the quads draw through.
   * @returns {number} RS_OK.
   * @carbon
   */
  Execute(_realTime, _simTime, renderContext)
  {
    const atlas = this.atlas;
    if (atlas)
    {
      const { vec2_0, vec2_1, vec4_0 } = TriStepRenderAtlas.scratch;
      const scaleX = this.brTexCoord[0] - this.tlTexCoord[0], scaleY = this.brTexCoord[1] - this.tlTexCoord[1];
      const offsetX = this.tlTexCoord[0] / scaleX, offsetY = this.tlTexCoord[1] / scaleY;
      const rw = 1 / (atlas.GetWidth() * scaleX), rh = 1 / (atlas.GetHeight() * scaleY);
      const margin = Math.max(Math.trunc(atlas.GetMargin()), 1);

      if (this.showFree)
      {
        // cpp:51-55: the border is the free colour at 0.6 brightness.
        vec4.set(vec4_0, this.freeColour[0] * 0.6, this.freeColour[1] * 0.6, this.freeColour[2] * 0.6, this.freeColour[3]);
        const freeAreas = atlas.GetFreeAreas();
        for (let i = 0; i < freeAreas.length; i++)
        {
          const rect = freeAreas[i];
          this._simpleOutColourHandle.SetValue(vec4_0);
          vec2.set(vec2_0, rect.left * rw - offsetX, rect.top * rh - offsetY);
          vec2.set(vec2_1, rect.right * rw - offsetX, rect.bottom * rh - offsetY);
          Tr2Renderer.drawScreenQuadRect(renderContext, this._areaEffect, vec2_0, vec2_1);

          this._simpleOutColourHandle.SetValue(this.freeColour);
          vec2.set(vec2_0, (rect.left + margin) * rw - offsetX, (rect.top + margin) * rh - offsetY);
          vec2.set(vec2_1, (rect.right - margin) * rw - offsetX, (rect.bottom - margin) * rh - offsetY);
          Tr2Renderer.drawScreenQuadRect(renderContext, this._areaEffect, vec2_0, vec2_1);
        }
      }

      if (this.showUsed)
      {
        if (!this.focus) this._simpleOutColourHandle.SetValue(this.borderColour);
        const usedAreas = atlas.GetUsedAreas();
        for (let i = 0; i < usedAreas.length; i++)
        {
          const rect = usedAreas[i];
          if (this.focus)
          {
            if (this.focus.GetX() - atlas.GetMargin() === rect.left && this.focus.GetY() - atlas.GetMargin() === rect.top)
            {
              vec4.scale(vec4_0, this.focusColour, 0.5 + 0.5 * Math.abs(Math.sin(Tr2Renderer.GetAnimationTime())));
              this._simpleOutColourHandle.SetValue(vec4_0);
            }
            else
            {
              this._simpleOutColourHandle.SetValue(this.borderColour);
            }
          }
          vec2.set(vec2_0, rect.left * rw - offsetX, rect.top * rh - offsetY);
          vec2.set(vec2_1, (rect.left + margin) * rw - offsetX, (rect.bottom - margin) * rh - offsetY);
          Tr2Renderer.drawScreenQuadRect(renderContext, this._areaEffect, vec2_0, vec2_1);
          vec2.set(vec2_0, rect.left * rw - offsetX, (rect.bottom - margin) * rh - offsetY);
          vec2.set(vec2_1, (rect.right - margin) * rw - offsetX, rect.bottom * rh - offsetY);
          Tr2Renderer.drawScreenQuadRect(renderContext, this._areaEffect, vec2_0, vec2_1);
          vec2.set(vec2_0, (rect.right - margin) * rw - offsetX, (rect.top + margin) * rh - offsetY);
          vec2.set(vec2_1, rect.right * rw - offsetX, rect.bottom * rh - offsetY);
          Tr2Renderer.drawScreenQuadRect(renderContext, this._areaEffect, vec2_0, vec2_1);
          vec2.set(vec2_0, (rect.left + margin) * rw - offsetX, rect.top * rh - offsetY);
          vec2.set(vec2_1, rect.right * rw - offsetX, (rect.top + margin) * rh - offsetY);
          Tr2Renderer.drawScreenQuadRect(renderContext, this._areaEffect, vec2_0, vec2_1);
        }
      }
    }
    return TriRenderStep.Result.RS_OK;
  }

  /** Execute's quad corners and the colour it writes to simpleOutColour. */
  static scratch = { vec2_0: vec2.create(), vec2_1: vec2.create(), vec4_0: vec4.create() };

}
