// Source: trinity/trinity/Tr2ImageIOHelpers.h
//   trinity/trinity/Tr2ImageIOHelpers.cpp:47-145
//   trinity/trinity/Resources/TriTextureRes.cpp:662-705 (DoPrepare)
//
// Carbon's bridge from a decoded bitmap to a `Tr2TextureAL`: `CreateTexture`
// builds one `Tr2SubresourceData` per (mip, layer), indexed
// `mip + layer * mipCount`, and calls the texture's `Create` with them as
// initial data (`Tr2ImageIOHelpers.cpp:104-128`). The texture resource calls it
// from `DoPrepare` on the main thread through `USE_MAIN_THREAD_RENDER_CONTEXT`
// and stores the result with `SetTexture` (`TriTextureRes.cpp:690-704`).
//
// WHERE OURS DIFFERS, AND WHY. The resource layer cannot reach a render
// context - `layers.json` forbids it - so the texture is made the first time a
// PREPARED resource is bound, through the context that binds it, and stored on
// the resource exactly where Carbon stores it. A resource not yet prepared
// yields null, and the parameter binds Carbon's fallback instead.
import { BitmapDimensions as Tr2BitmapDimensions } from "#imageio";
import { Tr2SubresourceData, Tr2TextureSubresource } from "#trinityal";
import { TextureType, Tr2CpuUsage, Tr2GpuUsage } from "#consts/render-context";


/**
 * The description and initial data a HostBitmap describes: Carbon's own
 * `CreateTexture` loop (`Tr2ImageIOHelpers.cpp:104-128`), one
 * `Tr2SubresourceData` per (mip, layer) indexed `i + j * trueMipCount`.
 *
 * @param {import("#imageio").HostBitmap} bitmap A valid bitmap.
 * @returns {{desc: Tr2BitmapDimensions, initialData: object[], memoryUse: number}|null}
 *   What to create, or null when the bitmap cannot be uploaded.
 */
export function DescribeBitmap(bitmap)
{
  if (!bitmap || !bitmap.IsValid()) return null;

  const mipCount = bitmap.GetTrueMipCount();
  const arraySize = bitmap.GetArraySize();
  const initialData = new Array(mipCount * arraySize);
  let memoryUse = 0;

  for (let layer = 0; layer < arraySize; ++layer)
  {
    for (let mip = 0; mip < mipCount; ++mip)
    {
      const sysMem = bitmap.GetMipRawData(mip, layer);

      if (!sysMem) return null;

      // A volume's slice pitch is ONE depth slice: CreateVolumeTexture divides
      // the mip by its depth (cpp:71). Every other type uses the whole mip
      // (cpp:31, 116). The whole mip as a volume's slice pitch made WebGPU
      // read each 64^3 LUT slice as 4096 rows and refuse the upload.
      const mipSize = bitmap.GetMipSize(mip);
      const sysMemSlicePitch = bitmap.GetType() === TextureType.TEX_TYPE_3D
        ? mipSize / Math.max(bitmap.GetMipDepth(mip), 1)
        : mipSize;

      initialData[mip + layer * mipCount] = new Tr2SubresourceData(sysMem, bitmap.GetMipPitch(mip), sysMemSlicePitch);
      memoryUse += mipSize;
    }
  }

  return {
    desc: Tr2BitmapDimensions.create__AllFields(bitmap.GetType(), bitmap.GetFormat(), bitmap.GetWidth(), bitmap.GetHeight(), bitmap.GetDepth(), mipCount, arraySize),
    initialData,
    memoryUse
  };
}


/**
 * Carbon's `Tr2ImageIOHelpers::CreateTexture( bitmap, out, memoryUse, ctx,
 * USAGE_IMMUTABLE )` (`Tr2ImageIOHelpers.cpp:93-128`): shader-resource usage,
 * every mip supplied at creation, and CPU read except for a volume, which
 * Carbon creates without it (`cpp:87`, `Tr2TextureAL.cpp:73-76`).
 *
 * adapted: Carbon fills an out-param texture and an out-param memoryUse and
 * returns a bool; this returns the texture, or null.
 *
 * @param {import("#imageio").HostBitmap} bitmap The decoded bitmap.
 * @param {object} renderContext The `Tr2RenderContext` to create through.
 * @param {string} [name] Debug name for the texture.
 * @returns {object|null} A `Tr2TextureAL`, or null.
 */
export function CreateTextureFromBitmap(bitmap, renderContext, name = "")
{
  const described = DescribeBitmap(bitmap);

  if (!described || !renderContext) return null;

  const texture = renderContext.CreateTexture(described.desc, {
    gpuUsage: Tr2GpuUsage.SHADER_RESOURCE,
    cpuUsage: bitmap.GetType() === TextureType.TEX_TYPE_3D ? Tr2CpuUsage.NONE : Tr2CpuUsage.READ,
    initialData: described.initialData
  });

  if (texture && name) texture.SetName(name);

  return texture;
}


/**
 * Creates the running backend's texture from a prepared texture resource.
 *
 * Carbon's `Tr2ImageIOHelpers::CreateTexture( bitmap, out, memoryUse, ctx,
 * USAGE_IMMUTABLE )`.
 *
 * @param {object} resource A prepared `TriTextureRes`.
 * @param {object} renderContext The `Tr2RenderContext` to create through.
 * @returns {object|null} A `Tr2TextureAL`, or null when nothing could be made.
 */
export function CreateTexture(resource, renderContext)
{
  return CreateTextureFromBitmap(resource.GetBitmap(), renderContext, resource.GetPath() || resource.name || "TriTextureRes");
}


/**
 * The resource's texture, made on first request once the resource is prepared.
 *
 * This is `TriTextureRes::DoPrepare`'s creation step (`TriTextureRes.cpp:690-704`)
 * moved to the first bind, for the reason in the head note. Once it is made, the
 * resource may let go of its bitmap (`TriTextureRes.textureCpuDataMode`).
 *
 * @param {object} resource A `TriTextureRes`.
 * @param {object} renderContext The `Tr2RenderContext` to create through.
 * @returns {object|null} The texture, or null while the resource is not ready.
 */
export function RealizeTexture(resource, renderContext)
{
  let texture = resource.GetTexture();
  if (!texture && resource.videoController && resource.videoController.video)
  {
    // A paused playlist has no new frame callback after device loss. Its
    // player recreates and presents the retained frame when a binding needs it.
    resource.videoController.video.Update();
    texture = resource.GetTexture();
  }
  if (!texture)
  {
    if (!renderContext || !resource.IsPrepared()) return null;
    texture = CreateTexture(resource, renderContext);
    if (!texture) return null;
    if (resource._ownTexture) resource._ownTexture.Destroy();
    resource._ownTexture = texture;
    resource.SetTexture(texture);
    // Ours: the GPU copy exists, so the resource may let go of its CPU copy (textureCpuDataMode).
    resource._DropLoadedBitmap();
  }
  return texture;
}


const videoSubresource = Tr2TextureSubresource.create__MipLevel(0);

/**
 * Browser adaptation of VideoPlayer's texture UpdateSubresource call.
 * The player owns sizing, presentation timing and frame deduplication; this
 * bridge keeps the AL's subresource type on the Trinity side of the boundary.
 * @param {object} texture Player's realized texture.
 * @param {object} source Browser-decoded frame source.
 * @param {object} renderContext Upload context.
 * @returns {number} The AL upload result.
 */
export function UpdateVideoTexture(texture, source, renderContext)
{
  return texture.UpdateSubresource(videoSubresource, source, 0, 0, renderContext);
}

/**
 * Carbon VideoPlayer::ClearTextures upload on the renderer side of the boundary.
 * @param {object} resource Shared video texture resource.
 * @param {object} renderContext Upload context.
 */
export function ClearVideoTexture(resource, renderContext)
{
  const texture = resource.GetTexture(), width = resource.GetWidth(), height = resource.GetHeight();
  if (texture && texture.IsValid() && width && height)
  {
    texture.UpdateSubresource(videoSubresource, new Uint8Array(width * height * 4), // alloc: explicit ClearTextures request, never normal presentation.
      width * 4, width * height * 4, renderContext);
  }
}
