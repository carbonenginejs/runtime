import { CjsGraph } from "../../../global/graph/CjsGraph.js";
// Source: trinity/trinity/Shader/Parameter/TriTextureParameter.h
// Source: trinity/trinity/Shader/Parameter/TriTextureParameter.cpp
import { exposure as be } from "#be";
import { type } from "#schema";
import { ICopierCustomAssignment } from "#blue";
import { INotify } from "#blue";
import { IInitialize } from "#blue";

import { Tr2EffectResource, Tr2EffectParameterAnnotation } from "#resource/shader";
import { TriTextureRes } from "#trinity/resources/texture";
import { blue, IBlueResource } from "#blue";
import { Tr2ColorSpace } from "#consts/render-context";
import { FNV1_INITIAL, hashFnv1String } from "#utils/hash";
import { ITriEffectResourceParameter } from "./ITriEffectResourceParameter.js";
import { ITriEffectParameter } from "./ITriEffectParameter.js";
import { ITriEffectTextureParameter } from "./ITriEffectTextureParameter.js";
import { ResourceFlags } from "./ITr2EffectValue.js";
import { RealizeTexture } from "../../core/Tr2ImageIOHelpers.js";
import { Tr2DeviceResource } from "../../core/device/Tr2DeviceResource.js";


/**
 * A named texture slot on an effect, owning the authored res path, the resolved
 * texture provider and the UV-density scales that drive mip selection.
 */
@be.define({
  name: "TriTextureParameter",
  // TriTextureParameter.h:17-21: the C++ base list, in Carbon's order.
  inherit: [ ITriEffectTextureParameter, IInitialize, INotify, ICopierCustomAssignment ],
  interfaces: [ ITriEffectParameter, ITriEffectResourceParameter, ITriEffectTextureParameter, IInitialize, INotify, ICopierCustomAssignment ],
  members: [
    [ be.ATTR_CHOOSER, "resourcePath", be.READWRITE | be.NOTIFY | be.PERSIST, null ],
    [ be.ATTR, "uavMipLevel", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "positionScale", be.READ ],
    [ be.ATTR, "resource", be.READ ],
    [ be.ATTR, "usedByCurrentTechnique", be.READ, "usedByCurrentEffect" ],
    [ be.ATTR, "usedByCurrentEffect", be.READ ],
    [ be.ATTR, "name", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "uvDensityScale0", be.READ ],
    [ be.ATTR, "uvDensityScale1", be.READ ],
    [ be.ATTR, "uvDensityScale2", be.READ ],
    [ be.ATTR, "uvDensityScale3", be.READ ],
    [ be.METHOD, "GetResourcePath", be.WRAP ],
    [ be.METHOD, "SetResource", be.WRAP ]
  ]
})
export class TriTextureParameter extends ITriEffectTextureParameter
{

  @type.path("TriTextureRes")
  resourcePath = "";


  @type.uint32
  uavMipLevel = 0;

  @type.float32
  positionScale = 0;

  @type.object.ref.weak("ITr2TextureProvider")
  resource = null;

  /** m_isUsedByEffect (bool) [READ]; also the "usedByCurrentTechnique" row (TriTextureParameter_Blue.cpp:54-55). */
  @type.boolean
  usedByCurrentEffect = false;



  @type.string
  name = "";

  @type.float32
  uvDensityScale0 = 0;

  @type.float32
  uvDensityScale1 = 0;

  @type.float32
  uvDensityScale2 = 0;

  @type.float32
  uvDensityScale3 = 0;

  /** @carbon */
  _cachedEffect = null;

  /**
   * m_resourceType: what the bound effect declares for this name - 2D, 3D, cube
   * and so on - set by RebuildEffectHandles (TriTextureParameter.cpp:327-349).
   * TEXTURE_TYPELESS until an effect declares it (cpp:13).
   *
   * @carbon
   */
  _resourceType = Tr2EffectResource.Type.TEXTURE_TYPELESS;

  /**
   * m_bindlessColorSpace: the colour space a bindless handle declares through
   * its Tr2sRGB annotation (cpp:356-362). Linear by default (cpp:17).
   *
   * @carbon
   */
  _bindlessColorSpace = Tr2ColorSpace.COLOR_SPACE_LINEAR;

  /** @carbon */
  _lowResResource = null;

  /** @carbon */
  _materials = [];

  /** @carbon */
  _textureLodEnabled = false;

  /**
   * The shader resource name this texture binds to.
   *
   * @implemented
   * @carbon
   */

  GetParameterName()
  {
    return this.name;
  }

  /**
   * Content hash: resource path (when set) then name.
   *
   * @adapted
   * @carbon
   */

  GetHashValue(startingHash = FNV1_INITIAL)
  {
    if (this.resourcePath)
    {
      startingHash = hashFnv1String(this.resourcePath, startingHash);
    }
    return hashFnv1String(this.name, startingHash);
  }

  /**
   * Carbon's SetParameterName (TriTextureParameter.cpp:33-36): assigns the
   * name and nothing else.
   *
   * @implemented
   * @param {string} name The parameter name.
   * @carbon
   */

  SetParameterName(name)
  {
    this.name = String(name);
  }

  /**
   * Carbon GetResourcePath (TriTextureParameter.cpp:110-118): the path of the
   * texture in use, which may be the low-res stand-in, or "" when that texture
   * is not a resource (a render target, say) or there is none.
   *
   * @implemented
   */
  GetResourcePath()
  {
    const resource = CjsGraph.cast(this.GetResource(), IBlueResource);
    return resource === null ? "" : resource.GetPath();
  }

  /**
   * Carbon's SetResourcePath (TriTextureParameter.cpp:120-127): when the
   * authored path is empty or different, stores it and calls OnModified, which
   * drops the attached texture and asks for the new one.
   *
   * @implemented
   * @param {string} resourcePath The authored texture path.
   * @carbon
   */

  SetResourcePath(resourcePath)
  {
    const path = String(resourcePath);
    if (this.resourcePath && this.resourcePath === path) return;
    this.resourcePath = path;
    this.OnModified("resourcePath");
  }

  /**
   * Attaches a resolved texture provider, discards any low-res stand-in,
   * re-resolves effect handles against the cached shader and notifies owning
   * materials.
   *
   * @adapted
   */
  SetResource(resource)
  {
    if (this.resource !== resource)
    {
      this._StopListening(this.resource);
      this.resource = resource;
      this._Listen(resource);
    }
    this._StopListening(this._lowResResource);
    this._lowResResource = null;
    this.RebuildEffectHandles(this._cachedEffect);
    this.OnTextureChanged();
  }

  /**
   * Copies a dynamically assigned provider, as TriTextureParameter.cpp:295-308.
   * Carbon declaration: TriTextureParameter::AssignTo (trinity/trinity/Shader/Parameter/TriTextureParameter.h:74).
   *
   * @implemented
   * @carbon
   */
  AssignTo(other, _copier)
  {
    if (!this.resourcePath && this.resource) other.SetResource(this.resource);
    return true;
  }

  /**
   * Carbon GetResource (cpp:271-290): the low-res stand-in while one is
   * active, released for good once the authored resource is ready.
   *
   * Carbon asks whether the authored resource has its texture, which it
   * creates in DoPrepare. Ours is created at first bind, which never happens
   * while the stand-in is the one bound, so readiness is asked as IsPrepared.
   *
   * @adapted
   * @carbon
   */

  GetResource()
  {
    if (this._lowResResource)
    {
      if (!this.resource.IsPrepared()) return this._lowResResource;
      this._StopListening(this._lowResResource);
      this._lowResResource = null;
    }
    return this.resource;
  }

  /**
   * Binds this parameter's texture into a resource-set description.
   *
   * Carbon `TriTextureParameter::CopyToResourceSet`
   * (`Shader/Parameter/TriTextureParameter.cpp`), which is this and nothing
   * else. THE CLASS HAD NO SUCH METHOD AT ALL until 2026-09-05 — the three
   * lesser texture parameters at least carried a `return false` stub, while
   * the main texture-bearing one carried nothing, so nothing bound.
   *
   * `flags` is Carbon's `ResourceFlags`, which a mapped resource stores in
   * `registerCount` — for a resource that field is a flag word, not a count.
   *
   * @implemented
   * @param {object} resourceDesc A `Tr2ResourceSetDescriptionAL`.
   * @param {number} stage A `ShaderType`.
   * @param {number} registerIndex The register.
   * @param {number} [flags] A `ResourceFlags` word; bit 0 is sRGB.
   * @returns {boolean} Whether the slot took the binding.
   * Carbon declaration: TriTextureParameter::CopyToResourceSet (trinity/trinity/Shader/Parameter/TriTextureParameter.h:42).
   */
  CopyToResourceSet(resourceDesc, stage, registerIndex, flags = 0, renderContext = null)
  {
    const colorSpace = (flags & ResourceFlags.RESOURCE_FLAG_SRGB)
      ? Tr2ColorSpace.COLOR_SPACE_SRGB
      : Tr2ColorSpace.COLOR_SPACE_LINEAR;

    // Carbon binds `m_cachedTexture`: the resource's `Tr2TextureAL`, or the
    // renderer's fallback while the resource is not loaded
    // (`TriTextureParameter.cpp:372-381`). The low-res stand-in wins while one
    // is active; `GetResource` already answers that question here.
    //
    // THE CONTEXT IS AN ADDED ARGUMENT. Carbon's resource makes its texture in
    // `DoPrepare` through a process-wide context; ours is made here, at first
    // bind, through the binding context (see `Tr2ImageIOHelpers`). Until the
    // resource is prepared an empty AL binding selects the backend fallback.
    // The resource's texture-change event, fired when it becomes prepared,
    // re-dirties the material so the realized texture replaces the fallback
    // on the next apply; a resource provider is never an AL texture value.
    const resource = this.GetResource();

    // NO RESOURCE AT ALL - an empty path, as Tonemapping::ApplyLuts gives its
    // unused LUT slots. Carbon binds Tr2Renderer::GetFallbackTexture here
    // (cpp:371-379), a static we cannot reach (see
    // Tr2TextureAnimationParameter.CopyToResourceSet); an empty srv, which the
    // backend fills with its dummy texture, is the same degraded bind.
    if (!resource) return resourceDesc.SetSrv__TextureAL(stage, registerIndex, null, colorSpace);

    const texture = RealizeTexture(resource, renderContext);
    return resourceDesc.SetSrv__TextureAL(stage, registerIndex, texture, colorSpace);
  }

  /** Providers whose texture-change event this parameter listens to (Carbon's m_resource and m_lowResResource). */
  _listening = new WeakSet();

  /**
   * Carbon's RegisterListener<TriTextureParameter, &OnTextureChanged>
   * (TriTextureParameter.cpp:225, :235, :258) on a provider's texture-change
   * event. The event holds this parameter weakly, through an unbound static
   * function, so a cached resource never keeps it alive.
   *
   * @param {ITr2TextureProvider|null} provider The texture provider.
   */
  _Listen(provider)
  {
    if (!provider || this._listening.has(provider)) return;
    this._listening.add(provider);
    provider.OnTextureChange().RegisterListener(this, TriTextureParameter._OnProviderTextureChange);
  }

  /**
   * Carbon's UnregisterListener( this ) (TriTextureParameter.cpp:144, :149,
   * :202, :207, :253, :263, :279) on a provider this parameter listens to.
   *
   * @param {ITr2TextureProvider|null} provider The texture provider.
   */
  _StopListening(provider)
  {
    if (!provider || !this._listening.has(provider)) return;
    this._listening.delete(provider);
    provider.OnTextureChange().UnregisterListener(this);
  }

  /** The registered callback: `this` is the listening parameter. */
  static _OnProviderTextureChange()
  {
    this.OnTextureChanged();
  }

  /**
   * Binds this parameter's texture as an unordered-access view at its mip.
   *
   * Carbon `TriTextureParameter::ApplyUav` (same file). No colour space: a UAV
   * is written, not sampled, so there is no transfer function to apply.
   *
   * @implemented
   * @param {object} resourceDesc A `Tr2ResourceSetDescriptionAL`.
   * @param {number} stage A `ShaderType`.
   * @param {number} registerIndex The register.
   * @returns {boolean} Whether the slot took the binding.
   * Carbon declaration: TriTextureParameter::ApplyUav (trinity/trinity/Shader/Parameter/TriTextureParameter.h:47).
   */
  ApplyUav(resourceDesc, stage, registerIndex)
  {
    // Carbon binds m_cachedTexture, the provider's texture (cpp:189-195).
    const resource = this.GetResource();
    return resourceDesc.SetUav__TextureAL(stage, registerIndex, resource ? resource.GetTexture() : null, this.uavMipLevel);
  }

  /**
   * Always true - a texture swap must dirty the owning materials' resource sets.
   *
   * @implemented
   * @carbon
   */

  SupportsDirtyNotification()
  {
    return true;
  }

  /**
   * Turns on screen-size-driven mip selection and stores the density scales; Carbon's spelling of the method name is kept.
   *
   * @adapted
   * @param uvDensityScale five scales: the world-position scale first, then the four UV-set scales
   * @carbon
   */

  EnableTextureLoding(uvDensityScale)
  {
    this._textureLodEnabled = true;
    this.positionScale = Number(uvDensityScale[0] ?? 0);
    this.uvDensityScale0 = Number(uvDensityScale[1] ?? 0);
    this.uvDensityScale1 = Number(uvDensityScale[2] ?? 0);
    this.uvDensityScale2 = Number(uvDensityScale[3] ?? 0);
    this.uvDensityScale3 = Number(uvDensityScale[4] ?? 0);
  }

  /**
   * Turns mip selection off, so UsedWithScreenSize then always requests LOD 0.
   *
   * @implemented
   * @carbon
   */

  DisableTextureLoding()
  {
    this._textureLodEnabled = false;
  }

  /**
   * Carbon TriTextureParameter::UsedWithScreenSize (cpp:53-97): takes the largest resolution demanded by the world-position and per-UV-set densities, compares it against the texture's native resolution, and asks the resource for the resulting mip level.
   *
   * @adapted
   * @returns {number} the requested LOD, 0 when LOD is disabled or no density applies
   * @carbon
   */

  UsedWithScreenSize(screenSize, worldRadius, uvDensities = [])
  {
    if (!this._textureLodEnabled)
    {
      this._requestResourceResolution(0);
      return 0;
    }
    let resolution = 0;
    const positionDensity = worldRadius * Number(this.positionScale ?? 0);
    if (positionDensity > 0)
    {
      resolution = Math.max(resolution, screenSize / positionDensity);
    }
    const scales = [Number(this.uvDensityScale0 ?? 0), Number(this.uvDensityScale1 ?? 0), Number(this.uvDensityScale2 ?? 0), Number(this.uvDensityScale3 ?? 0)];
    for (let i = 0; i < Math.min(uvDensities.length, scales.length); i++)
    {
      const density = Number(uvDensities[i]) * scales[i];
      if (density > 0)
      {
        resolution = Math.max(resolution, screenSize / density);
      }
    }
    let requestedLod = 0;
    // Carbon reads m_textureRes, its resource cast to TriTextureRes
    // (TriTextureParameter.cpp:237, 266); another provider has no LOD.
    const textureRes = CjsGraph.cast(this.GetResource(), TriTextureRes);
    const original = textureRes?.GetOriginalResolutionAsFloat() ?? 0;
    if (resolution > 0 && original > 0)
    {
      const requestedResolution = Math.max(1, resolution);
      const resolutionChange = Math.floor(original / requestedResolution);
      if (resolutionChange > 0)
      {
        requestedLod = Math.floor(Math.log2(resolutionChange));
      }
    }
    this._requestResourceResolution(requestedLod);
    return requestedLod;
  }

  /**
   * Carbon OnModified (TriTextureParameter.cpp:140-159): drops the texture
   * subscriptions and resources on every notification, then reinitializes
   * and rebuilds effect handles.
   *
   * @implemented
   * @carbon
   */

  OnModified(_propertyName)
  {
    this._StopListening(this.resource);
    this._StopListening(this._lowResResource);
    this.resource = null;
    this._lowResResource = null;
    this.Initialize();
    this.RebuildEffectHandles(this._cachedEffect);
    return true;
  }

  /**
   * Carbon Initialize (cpp:198-240): drop both resources, then fetch the
   * authored path through the resource manager. When the authored file is not
   * local but its `<base>_lowdetail<ext>` sibling is, the sibling is fetched
   * too and renders until the authored one is ready (see GetResource).
   *
   * @implemented
   * @carbon
   */

  Initialize()
  {
    this._StopListening(this.resource);
    this._StopListening(this._lowResResource);
    this.resource = null;
    this._lowResResource = null;

    if (this.resourcePath)
    {
      const request = path => blue.resMan.GetResource(path);

      // Carbon cpp:214-228, asking the same service: BePaths->FileExistsLocally
      // is blue.paths.FileExistsLocally, which in a browser means "already
      // fetched".
      if (!blue.paths.FileExistsLocally(this.resourcePath))
      {
        const dot = this.resourcePath.lastIndexOf(".");
        if (dot !== -1)
        {
          const lowResPath = `${this.resourcePath.slice(0, dot)}_lowdetail${this.resourcePath.slice(dot)}`;
          if (blue.paths.FileExistsLocally(lowResPath))
          {
            this._lowResResource = request(lowResPath);
            this._Listen(this._lowResResource);
          }
        }
      }

      this.resource = request(this.resourcePath);
      this._Listen(this.resource);
    }
    this.OnTextureChanged();
    return true;
  }

  /**
   * Carbon RebuildEffectHandles (TriTextureParameter.cpp:315-364): cache the
   * shader, and record whether it uses this name and what it declares there.
   * A reflected resource gives its type. A constant is a bindless handle: a 2D
   * texture unless its BindlessHandleType annotation names another type, in
   * the colour space its Tr2sRGB annotation gives.
   *
   * @adapted no GPU binding is cached. Carbon's CacheTexture picks the texture
   *   or `Tr2Renderer::GetFallbackTexture(m_resourceType)` here (cpp:367-381);
   *   ours realizes the texture at bind, and an empty binding takes the backend's
   *   dummy of the declared view dimension. Carbon asserts in debug builds when a
   *   bindless constant has no BindlessHandleType (cpp:351); release keeps 2D,
   *   and so does this.
   * @carbon
   */

  RebuildEffectHandles(effectRes)
  {
    this._cachedEffect = effectRes;
    this.usedByCurrentEffect = false;
    if (!this.name || !effectRes) return;

    const resource = effectRes.GetResource(this.name);
    if (resource)
    {
      this._resourceType = resource.type;
      this.usedByCurrentEffect = true;
    }
    else if (effectRes.GetConstant(this.name))
    {
      this.usedByCurrentEffect = true;
      this._resourceType = Tr2EffectResource.Type.TEXTURE_2D;
      this._bindlessColorSpace = Tr2ColorSpace.COLOR_SPACE_LINEAR;

      const annotations = effectRes.GetParameterAnnotations(this.name);
      if (annotations)
      {
        for (const annotation of annotations)
        {
          if (annotation.name === "BindlessHandleType" && annotation.type === Tr2EffectParameterAnnotation.Type.INT)
          {
            this._resourceType = annotation.intValue;
          }
          else if (annotation.name === "Tr2sRGB" && annotation.type === Tr2EffectParameterAnnotation.Type.BOOL)
          {
            this._bindlessColorSpace = annotation.boolValue ? Tr2ColorSpace.COLOR_SPACE_SRGB : Tr2ColorSpace.COLOR_SPACE_LINEAR;
          }
        }
      }
    }
  }

  /**
   * Registers a material to be notified when the texture changes; duplicates are
   * ignored.
   *
   * @implemented
   * @carbon
   */

  OnAddedToMaterial(material)
  {
    if (!this._materials.includes(material))
    {
      this._materials.push(material);
    }
  }

  /**
   * Stops notifying a material; the material reference is dropped, not the
   * texture.
   *
   * @implemented
   * @carbon
   */

  OnRemovedFromMaterial(material)
  {
    const index = this._materials.indexOf(material);
    if (index >= 0)
    {
      this._materials.splice(index, 1);
    }
  }

  /**
   * Renew the texture resource this parameter binds, and the low-detail
   * stand-in while one is shown (`ITriEffectResourceParameter.KeepAlive`).
   *
   * Ours: Carbon's reference-counted resources need no renewal. The cast is
   * Carbon's own `BlueCastPtr( m_resource )` to a resource
   * (TriTextureParameter.cpp:40, :112, :237): a provider need not be a cached
   * resource - a `Tr2TextureReference` is not one - and then there is nothing
   * to renew, unless the provider set through SetResource owns device objects
   * (a render target or depth stencil), which is renewed as a Tr2DeviceResource.
   *
   * @adapted
   */
  KeepAlive()
  {
    const resource = CjsGraph.cast(this.resource, IBlueResource);
    if (resource)
    {
      resource.KeepAlive();
    }
    else
    {
      const deviceResource = CjsGraph.cast(this.resource, Tr2DeviceResource);
      if (deviceResource) deviceResource.KeepAlive();
    }

    const lowRes = CjsGraph.cast(this._lowResResource, IBlueResource);
    if (lowRes) lowRes.KeepAlive();
  }

  /**
   * Tells every owning material that its resource sets and constant buffers are
   * stale.
   *
   * @adapted
   * @carbon
   */

  OnTextureChanged()
  {
    for (const material of this._materials)
    {
      material.ResourceChanged();
      material.MarkConstantBuffersDirty();
    }
  }

  /**
   * Asks the texture currently in use for a mip level, if it supports resolution
   * requests.
   */
  _requestResourceResolution(lod)
  {
    CjsGraph.cast(this.GetResource(), TriTextureRes)?.RequestResolution(lod);
  }

  /** JS convenience: raw values this parameter class claims for map-form inference. */
  static isValue(value)
  {
    return typeof value === "string";
  }

}

// Exact identities from TriTextureParameter_Blue.cpp; no exposure chain.
