import { BeClasses } from "#exposure/registry";
// Source: trinity/trinity/ITr2PickableScene.h
// Source: trinity/trinity/ITr2PickableScene.cpp
import { meta } from "#schema";
import { vec3 } from "#math/vec3";
import { ITr2Pickable } from "../ITr2Pickable.js";
import { TriBatchType, RenderingMode } from "#consts/graphics";
import { CullMode } from "#consts/render-context";
import { ALResult, Failed } from "#trinityal";
import { Tr2VariableStore } from "../variable/Tr2VariableStore.js";
import { convertProjectionCoordToWorldPickRay } from "../view/pickRay.js";
import { Tr2Renderer } from "../Tr2Renderer.js";
import { trinity } from "../../CjsTrinity.js";
import { TriVariableContentType } from "../../generated/trinityCore/enums.js";
import { mat4 } from "#math/mat4";

/** Carbon HUGE_NUMBER (blue/include/ITriConstants.h:46). */
const HUGE_NUMBER = 1.0e36;

/**
 * Native picking algorithm with nested result records and virtual scene hooks.
 *
 * @carbon
 */
export class ITr2PickableScene
{
  /** @carbon */
  static PickComponent = Object.freeze({ PICK_OBJECT: 1, PICK_AREA: 2, PICK_POSITION: 4, PICK_UV: 8 });

  /** PickObject's projection and view for the pick ray, and SetupTransformsForPicking's view; each is used before the call returns. */
  static scratch = { mat4_0: mat4.create(), mat4_1: mat4.create() };

  /**
   * Native immediate pick, adapted to await WebGPU. Each pass captures its own
   * mapping after submission. Camera state is restored before yielding, and
   * the candidate list is retained by this call until decoding finishes.
   *
   * @param {object} context The render context to pick with.
   * @param {number} x Screen x in pixels.
   * @param {number} y Screen y in pixels.
   * @param {TriProjection} projection The camera projection.
   * @param {TriView} view The camera view.
   * @param {TriViewport} viewport The viewport the pixel lies in.
   * @param {object} results Carbon's `PickResults`: `components` names what to pick; the found object and components are written back.
   * @returns {Promise<void>} Resolves when the pick has been decoded.
   * @adapted a WebGPU readback is asynchronous: returns a Promise; each pass is its own scene submission inside managed
   *   rendering, with the caller's cull mode resumed after it, and keeps its own mapping until it is decoded, which is
   *   after the camera state is popped, so the position uses projection.zn for the front clip. Tests context.IsValid()
   *   where Carbon tests Tr2Renderer::GetPoolAllocator(). The ray helper answers a record, or null for a matrix with no
   *   inverse where Carbon's returns false before writing its out parameters (TriMath.cpp:1070-1083), so a missing ray
   *   leaves the zero vectors Carbon goes on with. Calls no Tr2Renderer::BeginRenderContext or EndRenderContext;
   *   SetPerFrameDataForPicking runs once in each pass; the pick buffer is prepared here when it is not good; the
   *   accumulators are fetched here, given the context's pool allocator and handed to GetBatches and RenderPicking with
   *   the context
   * @carbon
   */
  async PickObject(context, x, y, projection, view, viewport, results)
  {
    results.object = null;
    const requested = results.components;
    results.components = 0;
    if (!context.IsValid()) return;
    // gTriDev->ScreenToProjection( x, y, &fx, &fy, viewport ) (cpp:52).
    const pixel = trinity.device.ScreenToProjection__Viewport(x, y, viewport);
    const { mat4_0, mat4_1 } = ITr2PickableScene.scratch;
    // Carbon's projTransform is a default-constructed Matrix, identity (ITr2PickableScene.cpp:63-64).
    const ray = convertProjectionCoordToWorldPickRay(pixel.x, pixel.y, projection.GetMatrixWithoutViewAdjustment(mat4.identity(mat4_0)), view.GetTransform(mat4_1));
    // Carbon ignores the helper's result and goes on with its zero-initialized vectors (cpp:50-51, :67).
    const start = vec3.create(), direction = vec3.create(); // alloc: request-owned ray retained across asynchronous readbacks.
    if (ray !== null)
    {
      vec3.copy(start, ray.start);
      vec3.copy(direction, ray.direction);
    }
    const esm = context.GetEffectStateManager();
    const mappings = [];
    let candidates = [];
    Tr2Renderer.PushProjection();
    Tr2Renderer.PushViewTransform();
    esm.PushViewport();
    try
    {
      this.SetupTransformsForPicking(pixel.x, pixel.y, projection, view, viewport);
      candidates = this.GetPickingObjectsToRender(direction, context).filter(object => BeClasses.DynamicCast(object, ITr2Pickable));
      const passes = this.GetRequiredPasses(requested);
      // Carbon's owners prepare the pick buffer once (Tr2InteriorScene.cpp:160); a use-driven one prepares on its
      // first pick, through the base, which records its state.
      const pickBuffer = this.GetPickBuffer();
      if (!candidates.length || !passes.length || !(pickBuffer.IsGood() || pickBuffer.PrepareResources())) return;
      Tr2Renderer.SetWorldTransform(mat4.identity(mat4_0)); // Tr2Renderer::SetWorldTransform( IdentityMatrix() ) (cpp:104).
      const opaque = this.GetOpaquePickingBatchAccumulator();
      const picking = this.GetPickingBatchAccumulator();
      try
      {
        opaque.SetTriPoolAllocator(context.GetTriPoolAllocator());
        if (picking) picking.SetTriPoolAllocator(context.GetTriPoolAllocator());
        this.GetBatches(candidates, opaque, picking);
        for (let i = 0; i < passes.length; i++)
        {
          const pass = passes[i];
          if (Failed(context.BeginScene())) continue;
          const managed = esm.IsManagedRendering();
          // The caller's winding: BeginManagedRendering's default cull is CW,
          // which would end a mirrored-cull span (Tr2EffectStateManager.cpp:670-690).
          const callerCull = esm.IsCullModeInverted() ? CullMode.CULLMODE_CCW : CullMode.CULLMODE_CW;
          let rendered = false;
          try
          {
            // Each pick owns a submission. Discard the caller's cached bindings:
            // EndScene clears backend state even when the managed handles match.
            esm.BeginManagedRendering();
            this.SetPerFrameDataForPicking(context);
            rendered = this.RenderPicking(opaque, picking, pass, context);
          }
          finally
          {
            esm.EndManagedRendering();
            try { context.EndScene(); }
            finally
            {
              // Resume the caller's mode and winding with an empty cache before
              // any readback yields; restoring old handles would suppress its
              // next rebind.
              if (managed) esm.BeginManagedRendering(callerCull);
            }
          }
          if (rendered) mappings.push({ pass, mapping: this.GetPickBuffer().MapForReading(context) });
        }
      }
      finally
      {
        opaque.Clear();
        if (picking) picking.Clear();
      }
    }
    finally
    {
      esm.PopViewport();
      Tr2Renderer.PopViewTransform();
      Tr2Renderer.PopProjection();
    }
    for (let i = 0; i < mappings.length; i++)
    {
      const pending = mappings[i];
      const mapped = await pending.mapping;
      if (mapped.result !== ALResult.S_OK) continue;
      // Native BufferResults is a nested record, not an independent class.
      const buffer = { objectId: 0xffffffff, areaId: 0, depth: 0, uv: [0, 0] };
      this.DecodeBufferPixel(mapped.data, pending.pass, buffer);
      this.GetPickBuffer().UnmapForReading(context);
      results.components |= pending.pass;
      if (pending.pass & 1)
      {
        results.object = buffer.objectId < candidates.length
          ? BeClasses.DynamicCast(candidates[buffer.objectId], ITr2Pickable).GetID(buffer.areaId) : null;
      }
      if (pending.pass & 2) results.area = buffer.areaId;
      if (pending.pass & 4) results.position = vec3.scaleAndAdd(vec3.create(), start, direction, buffer.depth - projection.zn); // alloc: position transferred into the caller-owned result.
      if (pending.pass & 8) results.uv = buffer.uv;
    }
  }

  /**
   * Carbon SetupTransformsForPicking (ITr2PickableScene.cpp:177-192): the
   * view and projection, then the projection scaled so one pixel covers the
   * viewport and centred on the pick point. AdjustProjection leaves the
   * translation row alone, so an orthographic projection is not recentred;
   * Carbon's own Tr2PrimitiveScene overrides for exactly that.
   *
   * @param {number} fx The pick point's x in projection space.
   * @param {number} fy The pick point's y in projection space.
   * @param {TriProjection} projection The camera projection, set on the renderer.
   * @param {TriView} view The camera view, set on the renderer.
   * @param {TriViewport} viewport The viewport whose size scales the projection.
   * @implemented
   * @carbon
   */
  SetupTransformsForPicking(fx, fy, projection, view, viewport)
  {
    const { mat4_0 } = ITr2PickableScene.scratch;
    Tr2Renderer.SetViewTransform(view.GetTransform(mat4_0));
    projection.SetProjection();

    // Projection is set up to scale the image such that the viewport is
    // covered by one pixel, translated to centre on the pick ray origin.
    const scaling = [ viewport.width, viewport.height ];
    const translation = [ -fx * scaling[0], -fy * scaling[1] ];
    Tr2Renderer.AdjustProjection(scaling, translation);
  }

  /**
   * Native object indices remain local to this call's retained candidate list.
   *
   * @param {Array<ITr2Renderable>} objects The pick candidates; each one's index becomes its per-object user data.
   * @param {ITriRenderBatchAccumulator} opaque The accumulator for opaque and opaque-prepass batches.
   * @param {ITriRenderBatchAccumulator|null} picking The accumulator for picking batches, or null.
   * @adapted follows Carbon before 924830978, which stores each object's index with SetUserData where Carbon at HEAD
   *   calls SetPickingPointer; the accumulators are arguments where Carbon fetches them and hands them back, so its
   *   allocator and empty-accumulator asserts and its return for a null opaque accumulator are absent
   * @carbon
   */
  GetBatches(objects, opaque, picking)
  {
    for (let i = 0; i < objects.length; i++)
    {
      const data = objects[i].GetPerObjectData(opaque);
      if (!data) continue;
      data.SetUserData(i);
      const count = opaque.GetBatchCount();
      objects[i].GetBatches(opaque, TriBatchType.TRIBATCHTYPE_OPAQUE, data);
      if (opaque.GetBatchCount() === count) objects[i].GetBatches(opaque, TriBatchType.TRIBATCHTYPE_OPAQUE_PREPASS, data);
      if (picking) objects[i].GetBatches(picking, TriBatchType.TRIBATCHTYPE_PICKING, data);
    }
    opaque.Finalize();
    if (picking) picking.Finalize();
  }

  /**
   * Carbon ITr2PickableScene::RenderPicking (ITr2PickableScene.cpp:272-322): the generic opaque/picking pass;
   * primitives override its draw choice. The pick buffer clears to the depth of HUGE_NUMBER between the clip
   * planes, held to 0-1, and each accumulator is finalized again before it draws.
   *
   * @param {ITriRenderBatchAccumulator} opaque The opaque picking batches.
   * @param {ITriRenderBatchAccumulator|null} picking The picking-area batches, or null.
   * @param {number} pass The `PickComponents` bits this pass queries.
   * @param {object} context The render context to draw through.
   * @returns {boolean} False when the pick buffer cannot begin or end rendering.
   * @adapted draws through RenderBatchesForPicking__ObjectId, the walk of Carbon before 924830978, where Carbon calls
   *   RenderBatchesForPicking; the context is an argument where Carbon takes the main-thread render context;
   *   PickingComponents is registered through RegisterVariableInternal with an explicit FLOAT4 type, since
   *   RegisterVariable cannot infer a type in JavaScript; DEFAULT_TECHNIQUE is written as its value, "Main"
   * @carbon
   */
  RenderPicking(opaque, picking, pass, context)
  {
    Tr2VariableStore.globalStore().RegisterVariableInternal("PickingComponents", TriVariableContentType.TRIVARIABLE_FLOAT4, [pass & 1 ? 1 : 0, pass & 2 ? 1 : 0, pass & 4 ? 1 : 0, pass & 8 ? 1 : 0]);

    const frontClip = Tr2Renderer.GetFrontClip();
    const initialDepth = Math.max(0, Math.min(1, (HUGE_NUMBER - frontClip) / (Tr2Renderer.GetBackClip() - frontClip)));

    const pickBuffer = this.GetPickBuffer();
    if (!pickBuffer.BeginRendering(initialDepth, context)) return false;

    if (opaque.GetBatchCount())
    {
      opaque.Finalize();
      context.GetEffectStateManager().ApplyStandardStates(RenderingMode.RM_PICKING);
      context.RenderBatchesForPicking__ObjectId(opaque, "Picking");
    }

    if (picking && this.RenderPickingAreasForComponents(pass))
    {
      picking.Finalize();
      context.GetEffectStateManager().ApplyStandardStates(RenderingMode.RM_PICKING);
      context.RenderBatchesForPicking__ObjectId(picking, "Main");
    }

    return pickBuffer.EndRendering(context);
  }

  /**
   * Native virtual scene hook.
   *
   * @param {object} _context The render context.
   * @abstract
   * @carbon
   */
  @meta.abstract
  SetPerFrameDataForPicking(_context)
  {
  }
  /**
   * Native virtual scene hook.
   *
   * @param {vec3} _direction The pick ray's world direction.
   * @param {object} _context The render context.
   * @abstract
   * @carbon
   */
  @meta.abstract
  GetPickingObjectsToRender(_direction, _context)
  {
  }
  /**
   * Native virtual scene hook.
   *
   * @abstract
   * @carbon
   */
  @meta.abstract
  GetOpaquePickingBatchAccumulator()
  {
  }
  /**
   * Native virtual scene hook.
   *
   * @abstract
   * @carbon
   */
  @meta.abstract
  GetPickingBatchAccumulator()
  {
  }
  /**
   * Native virtual scene hook.
   *
   * @param {number} _components The requested `PickComponents` bits.
   * @abstract
   * @carbon
   */
  @meta.abstract
  GetRequiredPasses(_components)
  {
  }
  /**
   * Native virtual scene hook.
   *
   * @param {number} _pass The `PickComponents` bits this pass queries.
   * @abstract
   * @carbon
   */
  @meta.abstract
  RenderPickingAreasForComponents(_pass)
  {
  }
  /**
   * Native virtual scene hook.
   *
   * @param {*} _data The pick buffer's pixel contents.
   * @param {number} _pass The `PickComponents` bits this pass queried.
   * @param {object} _results Carbon's `BufferResults`; receives the decoded fields.
   * @abstract
   * @carbon
   */
  @meta.abstract
  DecodeBufferPixel(_data, _pass, _results)
  {
  }
  /**
   * Native virtual scene hook.
   *
   * @abstract
   * @carbon
   */
  @meta.abstract
  GetPickBuffer()
  {
  }
}

meta.define("ITr2PickableScene")(ITr2PickableScene);

