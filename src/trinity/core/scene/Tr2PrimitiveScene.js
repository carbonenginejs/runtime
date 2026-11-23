// Source: trinity/trinity/Tr2PrimitiveScene.h
// Source: trinity/trinity/Tr2PrimitiveScene.cpp
// Source: trinity/trinity/Tr2PrimitiveScene_Blue.cpp
import { exposure as be } from "#be";
import { type } from "#schema";
import { getRegisteredConstructor } from "../../../global/blueexposure/registry.js";
import { mat4 } from "#math/mat4";
import { ITr2Scene } from "../ITr2Scene.js";
import { ITr2PickableScene } from "./ITr2PickableScene.js";
import { Tr2PickBuffer } from "./Tr2PickBuffer.js";
import { PixelFormat, ShaderType } from "#consts/render-context";
import { RenderingMode, TriBatchType } from "#consts/graphics";
import { TriRenderBatchAccumulator } from "../batch/TriRenderBatch/index.js";
import { TriPoolAllocator } from "../rawData/TriPoolAllocator.js";
import { RawData } from "../rawData/RawData.js";
import { Tr2RenderUtils } from "../Tr2RenderUtils.js";
import { Tr2ConstantBufferAL } from "#trinityal";
import { PER_FRAME_VS, Tr2Renderer } from "../Tr2Renderer.js";
import { Tr2VariableStore } from "../variable/Tr2VariableStore.js";
import { PROJECTION_TYPE } from "../../generated/shader/enums.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../context/Tr2RenderContext.js";
import { TriVariableContentType } from "../../generated/trinityCore/enums.js";
import { Tr2DeviceResource } from "../device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "../device/deviceResourceState.js";
import { BlueList } from "#blue";
import { Tr2PrimitiveSet } from "../line/Tr2PrimitiveSet.js";
import { Tr2PrimitiveText } from "../../generated/trinityCore/Tr2PrimitiveText.js";

/** Native primitive scene and tool handles. Text rendering is a separate port. */
@be.define({
  name: "Tr2PrimitiveScene",
  // Tr2PrimitiveScene.h:29-32: the C++ base list, in Carbon's order.
  inherit: [ ITr2Scene, ITr2PickableScene, Tr2DeviceResource ],
  interfaces: [ ITr2Scene ],
  members: [
    [ be.ATTR, "primitives", be.READ | be.PERSIST ],
    [ be.ATTR, "textLabels", be.READ | be.PERSIST ],
    [ be.ATTR, "manipulator", be.READWRITE ],
    [ be.METHOD, "PickObject", be.WRAP_OPTIONAL_ARGS, 1 ],
    [ be.METHOD, "PickPointAndObject" ]
  ]
})
export class Tr2PrimitiveScene extends ITr2PickableScene
{
  @type.list("Tr2PrimitiveSet")
  primitives = new BlueList(Tr2PrimitiveSet, { className: "Tr2PrimitiveSet" });


  @type.list("Tr2PrimitiveText")
  textLabels = new BlueList(Tr2PrimitiveText, { className: "Tr2PrimitiveText" });

  @type.object.ref.weak("Tr2ManipulationTool")
  manipulator = null;

  /** @carbon */
  @type.object.embed("Tr2PickBuffer")
  _pickBuffer = new Tr2PickBuffer(PixelFormat.PIXEL_FORMAT_R32G32B32A32_FLOAT, 1);
  /** @carbon */
  @type.object.embed("TriPoolAllocator")
  _allocator = new TriPoolAllocator().RegisterCatalog();
  /** @carbon */
  @type.object.embed("ITriRenderBatchAccumulator")
  _opaqueBatches = new TriRenderBatchAccumulator().SetTriPoolAllocator(this._allocator);
  /** @carbon */
  @type.object.embed("ITriRenderBatchAccumulator")
  _pickingBatches = new TriRenderBatchAccumulator().SetTriPoolAllocator(this._allocator);
  /** @carbon */
  _vertexConstants = new Tr2ConstantBufferAL();
  _frameData = RawData.create("Tr2PerFrameVSData");

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; Tr2PrimitiveScene.h:29-32).
  // The bag's inherit copies its methods, not its fields. Ours: Carbon's Tr2DeviceResource has no data
  // members (Tr2DeviceResource.h:22-62).

  /** Infrastructure lives until explicit teardown, never idle purge. */
  _neverPurge = true;

  /** Tr2DeviceResource: `NONE` or `PREPARED` (`Tr2DeviceResourceState`). */
  _state = Tr2DeviceResourceState.NONE;

  /** Tr2DeviceResource: accumulated active-frame time (Blue ticks) of the last use. */
  _stamp = 0;

  /** Tr2DeviceResource: moves on whenever this resource's registration stops being valid, so the old entry is dropped. */
  _generation = 0;

  /** Tr2DeviceResource: the generation of its entry in the registry, so it is registered once per generation. */
  _registeredGeneration = -1;

  /** Tr2DeviceResource: accumulated active-frame time (Blue ticks) before which a failed prepare is not tried again. */
  _retryAt = 0;

  /** Native device-resource registration with lazy attachment preparation. */
  constructor()
  {
    super();
    getRegisteredConstructor("TriDevice").RegisterResource(this);
  }

  /**
   * Immediate object picking becomes awaitable on browser backends.
   *
   * @adapted
   * @renamed PickObjectOnly
   */
  async PickObject(x, y, projection, view, viewport, _flags = 0)
  {
    const result = { components: 1, object: null };
    await super.PickObject(Tr2RenderContext_GetMainThreadRenderContext(), x, y, projection, view, viewport, result);
    return result.object;
  }

  /**
   * Native object/point tuple, with an awaitable readback.
   *
   * @adapted
   */
  async PickPointAndObject(x, y, projection, view, viewport)
  {
    const result = { components: 5, object: null };
    await super.PickObject(Tr2RenderContext_GetMainThreadRenderContext(), x, y, projection, view, viewport, result);
    return result.object ? [result.object, result.position] : null;
  }

  /**
   * Native back-to-front primitive draw, inside the caller's render context.
   *
   * @adapted
   * @carbon
   */
  Render(context)
  {
    if (this.textLabels.length) throw new Error("Tr2PrimitiveText rendering is not ported.");
    const objects = this.GetPickingObjectsToRender(null, context);
    objects.sort((a, b) => b.GetSortValue() - a.GetSortValue());
    this.SetupPerFrameData(context);
    const esm = context.GetEffectStateManager(), inverted = esm.IsDepthTestInverted(), managed = esm.IsManagedRendering();
    esm.BeginManagedRendering();
    try
    {
      this._opaqueBatches.SetTriPoolAllocator(this._allocator);
      for (const object of objects)
      {
        object.GetBatches(this._opaqueBatches, TriBatchType.TRIBATCHTYPE_OPAQUE, object.GetPerObjectData(this._opaqueBatches));
      }
      this._opaqueBatches.Finalize();
      esm.SetInvertedDepthTest(true);
      esm.ApplyStandardStates(RenderingMode.RM_OPAQUE);
      context.RenderBatches(this._opaqueBatches);
    }
    finally
    {
      this._opaqueBatches.Clear();
      this._allocator.Clear();
      esm.SetInvertedDepthTest(inverted);
      if (!managed) esm.EndManagedRendering();
    }
  }

  /**
   * Native empty scene update; manipulators update when rendered or picked.
   *
   * @implemented
   * @carbon
   */
  Update(_realTime, _simTime)
  {
  }

  /**
   * Native empty debug-render entry point.
   *
   * @implemented
   * @carbon
   */
  RenderDebugInfo(_context)
  {
  }

  /**
   * Native empty prepare hook; constants are created when first filled.
   *
   * @implemented
   * @carbon
   */
  _OnPrepareResources()
  {
    return true;
  }

  /**
   * Native device-resource diagnostic description.
   *
   * @adapted
   */
  GetDescription()
  {
    return "Tr2PrimitiveScene";
  }

  /**
   * Native constant-buffer release.
   *
   * @adapted
   * @carbon
   */
  ReleaseResources()
  {
    // m_vertexConstants = Tr2ConstantBufferAL() (Tr2PrimitiveScene.cpp:139).
    this._vertexConstants.Destroy();
  }

  /**
   * Explicit destruction releases the owned picker and device registration.
   *
   * Carbon: ~Tr2PrimitiveScene (trinity/trinity/Tr2PrimitiveScene.cpp:38-44).
   * @adapted Explicit owned allocator destruction replaces CCP_DELETE; existing batch/picker cleanup remains, and the graph dispatches each base hook.
   * @returns {void}
   */
  _Destructor()
  {
    this.ReleaseResources();
    this._pickBuffer.Destruct();
    this._opaqueBatches.Clear();
    this._pickingBatches.Clear();
    this._allocator.Destruct();
  }

  /**
   * Carbon SetupTransformsForPicking (Tr2PrimitiveScene.cpp:152-183): an
   * orthographic projection is rebuilt as a one-pixel square off-centre
   * box, keeping its width-based extent; any other is scaled as the base
   * does.
   *
   * @implemented
   * @carbon
   */
  SetupTransformsForPicking(fx, fy, projection, view, viewport)
  {
    Tr2Renderer.SetViewTransform(view.GetTransform(mat4.create()));
    projection.SetProjection();

    if (Tr2Renderer.GetCurrentProjectionType() === PROJECTION_TYPE.PT_ORTHOGONAL)
    {
      fx *= Tr2Renderer.GetOrthoWidth() / 2;
      fy *= Tr2Renderer.GetOrthoHeight() / 2;
      const metersPerPixel = (Tr2Renderer.GetOrthoWidth() / viewport.width) / 2;
      Tr2Renderer.SetOrthoProjection__LeftRightBottomTop(fx - metersPerPixel,
        fx + metersPerPixel,
        fy - metersPerPixel,
        fy + metersPerPixel,
        Tr2Renderer.GetFrontClip(),
        Tr2Renderer.GetBackClip());
    }
    else
    {
      // Projection is set up to scale the image such that the viewport is
      // covered by one pixel, translated to centre on the pick ray origin.
      const scaling = [ viewport.width, viewport.height ];
      const translation = [ -fx * scaling[0], -fy * scaling[1] ];
      Tr2Renderer.AdjustProjection(scaling, translation);
    }
  }

  /**
   * Native zero-initialized per-frame struct, with the three transposed matrices.
   *
   * @adapted
   * @carbon
   */
  SetupPerFrameData(context)
  {
    const mat4_0 = mat4.alloc();
    try
    {
      const data = this._frameData;
      data.GetData().fill(0);
      const view = Tr2Renderer.GetViewTransform();
      const projection = Tr2Renderer.GetReversedDepthProjectionTransform(mat4.create());
      const combined = mat4.multiply(mat4.identity(mat4_0), projection, view);
      data.SetAndTranspose("ViewMat", view);
      data.SetAndTranspose("ProjectionMat", projection);
      data.SetAndTranspose("ViewProjectionMat", combined);
      const bytes = data.GetData();
      Tr2RenderUtils.fillAndSetConstants(this._vertexConstants, bytes, bytes.byteLength, 1 << ShaderType.VERTEX_SHADER, PER_FRAME_VS, context);
    }
    finally
    {
      mat4.unalloc(mat4_0);
    }
  }

  /**
   * Native per-frame hook.
   *
   * @implemented
   * @carbon
   */
  SetPerFrameDataForPicking(context)
  {
    this.SetupPerFrameData(context);
  }

  /**
   * Native primitive and current manipulator visibility gather.
   *
   * @adapted
   * @carbon
   */
  GetPickingObjectsToRender(_direction, context = Tr2RenderContext_GetMainThreadRenderContext())
  {
    const objects = [];
    for (const primitive of this.primitives)
    {
      primitive.UpdateTransform();
      objects.push(primitive);
    }
    if (this.manipulator)
    {
      this.manipulator.Update(context);
      objects.push(...this.manipulator.GetPrimitivesToRender());
    }
    return objects;
  }

  /**
   * Native scene-owned accumulator.
   *
   * @implemented
   * @carbon
   */
  GetOpaquePickingBatchAccumulator()
  {
    return this._opaqueBatches;
  }
  /**
   * Native scene-owned accumulator.
   *
   * @implemented
   * @carbon
   */
  GetPickingBatchAccumulator()
  {
    return this._pickingBatches;
  }
  /**
   * Native primitive picking areas always participate.
   *
   * @implemented
   * @carbon
   */
  RenderPickingAreasForComponents(_pass)
  {
    return true;
  }
  /**
   * Native scene-owned float picking target.
   *
   * @implemented
   * @carbon
   */
  GetPickBuffer()
  {
    return this._pickBuffer;
  }

  /**
   * Returns native pass masks instead of an output array and count.
   *
   * @adapted
   * @carbon
   */
  GetRequiredPasses(requested)
  {
    const passes = [];
    if (requested & 3) passes.push(requested & 3);
    if (requested & 8) passes.push(8);
    if (requested & 4)
    {
      if (passes.length) passes[0] |= 4;
      else passes.push(4);
    }
    return passes;
  }

  /**
   * Native float decoding; the donor does not write areaId for primitives.
   *
   * @adapted
   * @carbon
   */
  DecodeBufferPixel(data, pass, results)
  {
    const pixel = new DataView(data.buffer, data.byteOffset, 16);
    const b = pixel.getFloat32(0, true), g = pixel.getFloat32(4, true);
    const r = pixel.getFloat32(8, true), a = pixel.getFloat32(12, true);
    if (pass & 8) results.uv = [b, g];
    else results.objectId = a === 1 ? 0xffffffff : (((Math.trunc(g) & 0xffff) - 1) >>> 0);
    results.depth = r;
  }

  /**
   * Native primitive pass draws dedicated picking geometry only.
   *
   * @adapted
   * @carbon
   */
  RenderPicking(_opaque, picking, pass, context)
  {
    const esm = context.GetEffectStateManager(), inverted = esm.IsDepthTestInverted();
    esm.SetInvertedDepthTest(true);
    Tr2VariableStore.globalStore().RegisterVariableInternal("PickingComponents", TriVariableContentType.TRIVARIABLE_FLOAT4, [pass & 1 ? 1 : 0, pass & 2 ? 1 : 0, pass & 4 ? 1 : 0, pass & 8 ? 1 : 0]);
    try
    {
      if (!this._pickBuffer.BeginRendering(0, context)) return false;
      try
      {
        if (picking && this.RenderPickingAreasForComponents(pass))
        {
          picking.Finalize();
          esm.ApplyStandardStates(RenderingMode.RM_PICKING);
          context.RenderBatchesForPicking__ObjectId(picking, "Main");
        }
        return true;
      }
      finally { this._pickBuffer.EndRendering(context); }
    }
    finally { esm.SetInvertedDepthTest(inverted); }
  }
}

