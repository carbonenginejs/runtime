import { BeClasses } from "#exposure/registry";
// Source: trinity/trinity/Shader/Parameter/TriTextureParameter.h
// Source: trinity/trinity/Shader/Parameter/TriTextureParameter.cpp
import { exposure as be } from "#be";
import { meta, type } from "#schema";
import { ICopierCustomAssignment } from "#blue";
import { INotify } from "#blue";
import { IInitialize } from "#blue";

import { Tr2EffectResource, Tr2EffectParameterAnnotation } from "#resource/shader";
import { TriTextureRes } from "#trinity/resources/texture";
import { blue, IBlueResource } from "#blue";
import { Tr2ColorSpace } from "#consts/render-context";
import { hashFnv1String } from "#utils/hash";
import { ITriEffectResourceParameter } from "./ITriEffectResourceParameter.js";
import { ITriEffectParameter } from "./ITriEffectParameter.js";
import { ITriEffectTextureParameter } from "./ITriEffectTextureParameter.js";
import { ResourceFlags } from "./ITr2EffectValue.js";
import { RealizeTexture } from "../../core/Tr2ImageIOHelpers.js";
import { Tr2DeviceResource } from "../../core/device/Tr2DeviceResource.js";


/**
 * A named texture slot on an effect, owning the authored res path, the resolved
 * texture provider and the UV-density scales that drive mip selection.
 *
 * Departs from Carbon: a slot does not listen to its texture's OnTextureChange event. Carbon registers
 * OnTextureChanged on its texture and its low-res texture (TriTextureParameter.cpp:225, :235, :258) and
 * unregisters it (:144, :149, :202, :207, :253, :263, :279), because its slot keeps a copy of the GPU
 * texture (m_cachedTexture, refreshed by CacheTexture, :369-382) that a swap leaves stale. Ours keeps no
 * copy: SetSrv and SetUav read the current GPU texture at each bind, so CacheTexture is listed unused. Listening would refresh nothing, and
 * the event needs a WeakRef for every slot, thousands in a busy scene.
 *
 * No AddUsedTexture override (TriTextureParameter.cpp:171-174): it lists bindless textures for
 * Tr2Material::GetUsedBindlessTextures (Tr2Material.cpp:372-404), which is not ported, so nothing would call it.
 */
@be.define({
  name: "TriTextureParameter",
  // TriTextureParameter.h:17-21: the C++ base list, in Carbon's order.
  inherit: [ ITriEffectTextureParameter, IInitialize, INotify, ICopierCustomAssignment ],
  // CacheTexture (TriTextureParameter.cpp:369-382) refreshes a copy of the GPU texture that ours does not keep.
  unused: [ "CacheTexture" ],
  interfaces: [ ITriEffectParameter, ITriEffectResourceParameter, ITriEffectTextureParameter, IInitialize, INotify, ICopierCustomAssignment ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR_CHOOSER, "resourcePath", be.READWRITE | be.NOTIFY | be.PERSIST, null ],
    [ be.ATTR, "resource", be.READ ],
    [ be.ATTR, "uavMipLevel", be.READWRITE | be.PERSIST ],
    [ be.ATTR_INDEX, "positionScale", be.READ, 0, "uvDensityScale" ],
    [ be.ATTR_INDEX, "uvDensityScale0", be.READ, 1, "uvDensityScale" ],
    [ be.ATTR_INDEX, "uvDensityScale1", be.READ, 2, "uvDensityScale" ],
    [ be.ATTR_INDEX, "uvDensityScale2", be.READ, 3, "uvDensityScale" ],
    [ be.ATTR_INDEX, "uvDensityScale3", be.READ, 4, "uvDensityScale" ],
    [ be.ATTR, "usedByCurrentTechnique", be.READ ],
    [ be.ATTR, "usedByCurrentEffect", be.READ ],
    [ be.METHOD, "SetResource", be.WRAP ],
    [ be.METHOD, "GetResourcePath", be.WRAP ]
  ]
})
export class TriTextureParameter extends ITriEffectTextureParameter
{

  /** m_resourcePath (std::string) @carbon */
  @type.path("TriTextureRes")
  resourcePath = "";


  /** m_uavMipLevel (uint32_t) [READWRITE, PERSIST] */
  @type.uint32
  uavMipLevel = 0;

  /**
   * m_uvDensityScale (std::array<float, UV_SET_MAX_COUNT>, TriTextureParameter.h:104): the world-position density
   * scale, then the four UV sets'. Carbon exposes one element per row: positionScale, then uvDensityScale0 to
   * uvDensityScale3 [READ] (TriTextureParameter_Blue.cpp:47-51).
   */
  @type.float32.array(5)
  @meta.ui({
    group: "LOD"
  })
  @meta.ui({
    group: "LOD"
  })
  @meta.ui({
    group: "LOD"
  })
  @meta.ui({
    group: "LOD"
  })
  @meta.ui({
    group: "LOD"
  })
  uvDensityScale = [ 0, 0, 0, 0, 0 ];

  // A plain ref keeps the texture visible to resource walks while the parameter uses it.
  // The resource manager owns its lifetime.
  /** m_resource (ITr2TextureProviderPtr) [READ] */
  @type.object.ref("ITr2TextureProvider")
  resource = null;

  /** m_textureRes: m_resource as a TriTextureRes, cast where m_resource is set (cpp:237, :266); null for another provider. */
  _textureRes = null;

  /** m_isUsedByEffect (bool) [READ], exposed as "usedByCurrentTechnique" (TriTextureParameter_Blue.cpp:54). */
  @type.boolean
  usedByCurrentTechnique = false;



  /** m_name (BlueSharedString) [READWRITE, NOTIFY, PERSIST] */
  @type.sharedString
  name = "";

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
   * Carbon's second name for m_isUsedByEffect, "usedByCurrentEffect" (TriTextureParameter_Blue.cpp:55): reads usedByCurrentTechnique.
   *
   * @implemented
   * @returns {boolean} Whether the current technique uses the parameter.
   */
  @type.boolean
  get usedByCurrentEffect()
  {
    return this.usedByCurrentTechnique;
  }

  /**
   * The shader resource name this texture binds to.
   *
   * @implemented
   * @returns {string} The parameter's name.
   * @carbon
   */
  GetParameterName()
  {
    return this.name;
  }

  /**
   * Content hash: the bound resource's path, when the resource is a blue
   * resource, then the name (TriTextureParameter.cpp:38-46).
   *
   * @adapted JavaScript has no interned name pointer to hash, so the name's characters are hashed.
   * @param {number} startingHash The hash to continue from.
   * @returns {number} The hash.
   * @carbon
   */
  GetHashValue(startingHash)
  {
    const currentRes = BeClasses.DynamicCast(this.resource, IBlueResource);
    if (currentRes !== null)
    {
      startingHash = hashFnv1String(currentRes.GetPath(), startingHash);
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
   * @returns {string} The path of the texture in use, or "".
   */
  GetResourcePath()
  {
    const resource = BeClasses.DynamicCast(this.GetResource(), IBlueResource);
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
   * @adapted Does not listen to the texture. Carbon unregisters from the old textures and registers on the new one (TriTextureParameter.cpp:253, :258, :263) to refresh m_cachedTexture (:369-382); ours reads the current texture at each bind.
   * @param {object|null} resource The texture provider.
   */
  SetResource(resource)
  {
    this.resource = resource;
    this._lowResResource = null;
    this._textureRes = BeClasses.DynamicCast(this.resource, TriTextureRes);
    this.RebuildEffectHandles(this._cachedEffect);
    this.OnTextureChanged();
  }

  /**
   * Copies a dynamically assigned provider, as TriTextureParameter.cpp:295-308.
   * Carbon declaration: TriTextureParameter::AssignTo (trinity/trinity/Shader/Parameter/TriTextureParameter.h:74).
   *
   * @implemented
   * @param {TriTextureParameter} other The parameter that takes the provider.
   * @param {*} _copier The copier; unused.
   * @returns {boolean} True.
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
   * creates in DoPrepare. Ours does too, except while the device cannot create
   * resources: then the first bind makes it, which never happens while the
   * stand-in is the one bound, so readiness is asked as IsPrepared.
   *
   * @adapted Readiness is IsPrepared, and nothing is unregistered: Carbon stops listening to the stand-in here (TriTextureParameter.cpp:279); ours never listens, because it reads the current texture at each bind.
   * @returns {object|null} The low-res stand-in while it is active, otherwise the resource.
   * @carbon
   */
  GetResource()
  {
    if (this._lowResResource)
    {
      if (!this.resource.IsPrepared()) return this._lowResResource;
      this._lowResResource = null;
    }
    return this.resource;
  }

  /**
   * Binds the selected texture resource with the requested color space.
   * Carbon: SetSrv (trinity/Shader/Parameter/TriTextureParameter.cpp:177-186, 1bcd480b).
   * @adapted The applying context makes a prepared texture the device could not make in its prepare. An empty handle selects the browser AL placeholder while unavailable.
   * @param {number} stage Shader stage.
   * @param {number} registerIndex Destination register.
   * @param {number} flags ResourceFlags word.
   * @param {Tr2RenderContext} renderContext Binding context.
   * @returns {void}
   * @carbon
   */
  SetSrv(stage, registerIndex, flags, renderContext)
  {
    const colorSpace = (flags & ResourceFlags.RESOURCE_FLAG_SRGB)
      ? Tr2ColorSpace.COLOR_SPACE_SRGB
      : Tr2ColorSpace.COLOR_SPACE_LINEAR;
    const resource = this.GetResource();
    const texture = resource ? RealizeTexture(resource, renderContext) : null;

    renderContext.SetSrv__TextureAL(stage, registerIndex, texture, colorSpace);
  }

  /**
   * Binds this parameter's texture as an unordered-access view at its mip.
   * Carbon: SetUav (trinity/Shader/Parameter/TriTextureParameter.cpp:189-195, 1bcd480b).
   * @adapted The provider's texture is read directly and null represents an empty AL texture handle.
   * @param {number} stage Shader stage.
   * @param {number} registerIndex Destination register.
   * @param {Tr2RenderContext} renderContext Binding context.
   * @returns {void}
   * @carbon
   */
  SetUav(stage, registerIndex, renderContext)
  {
    const resource = this.GetResource();
    renderContext.SetUav__TextureAL(stage, registerIndex, resource ? resource.GetTexture() : null, this.uavMipLevel);
  }

  /**
   * A texture swap marks the owning materials' used textures dirty.
   *
   * @implemented
   * @returns {boolean} True.
   * @carbon
   */
  SupportsDirtyNotification()
  {
    return true;
  }

  /**
   * Turns on screen-size-driven mip selection and stores the density scales; Carbon's spelling of the method name is kept.
   *
   * @implemented
   * @param uvDensityScale five scales: the world-position scale first, then the four UV-set scales
   * @carbon
   */
  EnableTextureLoding(uvDensityScale)
  {
    this._textureLodEnabled = true;
    for (let i = 0; i < this.uvDensityScale.length; i++) this.uvDensityScale[i] = uvDensityScale[i];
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
   * Carbon TriTextureParameter::UsedWithScreenSize (cpp:53-103): with a TriTextureRes bound, takes the largest
   * resolution demanded by the world-position and per-UV-set densities, compares it against the texture's native
   * resolution, and asks the resource for the resulting mip level; LOD 0 when mip selection is off or there are no UV
   * densities. Without a TriTextureRes it asks nothing.
   *
   * @adapted
   * @param {number} screenSize The object's size on screen.
   * @param {number} worldRadius The object's world radius.
   * @param {number[]} uvDensities The density of each UV set.
   * @returns {number} The requested LOD; 0 when no TriTextureRes is bound.
   * @carbon
   */
  UsedWithScreenSize(screenSize, worldRadius, uvDensities)
  {
    let requestedLod = 0;
    // Another provider has no LOD.
    const textureRes = this._textureRes;
    if (textureRes !== null)
    {
      if (this._textureLodEnabled && uvDensities.length !== 0)
      {
        let i = 0;
        let resolution = 0;

        const density = worldRadius * this.uvDensityScale[0];
        if (density > 0)
        {
          resolution = Math.max(resolution, screenSize / density);
        }

        for (let j = 0; j < uvDensities.length; j++)
        {
          const uv = uvDensities[j];
          const scale = this.uvDensityScale[1 + i++];
          const density = uv * scale;
          if (density > 0)
          {
            resolution = Math.max(resolution, screenSize / density);
          }
        }
        if (resolution !== 0)
        {
          const requestedResolution = Math.max(1, resolution);
          const resolutionChange = Math.floor(textureRes.GetOriginalResolutionAsFloat() / requestedResolution);
          if (resolutionChange > 0)
          {
            // Carbon's log2 of resolutionChange, as its __APPLE__ branch writes it (cpp:87-93).
            requestedLod = 31 - Math.clz32(resolutionChange);
          }
        }
      }
      textureRes.RequestResolution(requestedLod);
    }
    return requestedLod;
  }

  /**
   * Carbon OnModified (TriTextureParameter.cpp:140-159): drops the resources on
   * every notification, then reinitializes and rebuilds effect handles.
   *
   * @param {string} _propertyName The changed member's name; unused, every change reloads.
   * @returns {boolean} True.
   * @carbon
   * @adapted The graph root's OnModified dispatches to this per-member body. Nothing is unregistered: Carbon stops listening to both textures here (TriTextureParameter.cpp:144, :149); ours never listens, because it reads the current texture at each bind.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(_propertyName)
  {
    this.resource = null;
    this._lowResResource = null;
    this._textureRes = null;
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
   * @adapted Does not listen to the textures. Carbon unregisters from the old ones and registers on the new ones (TriTextureParameter.cpp:202, :207, :225, :235) to refresh m_cachedTexture (:369-382); ours reads the current texture at each bind.
   * @returns {boolean} True.
   * @carbon
   */
  Initialize()
  {
    this.resource = null;
    this._lowResResource = null;
    this._textureRes = null;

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
          }
        }
      }

      this.resource = request(this.resourcePath);
      this._textureRes = BeClasses.DynamicCast(this.resource, TriTextureRes);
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
   *   or `Tr2Renderer::GetFallbackTexture(m_resourceType)` here (cpp:369-382);
   *   ours realizes the texture at bind, and an empty binding takes the backend's
   *   dummy of the declared view dimension. Carbon asserts in debug builds when a
   *   bindless constant has no BindlessHandleType (cpp:351); release keeps 2D,
   *   and so does this.
   * @param {object|null} effectRes The shader to resolve against; null when there is none.
   * @carbon
   */
  RebuildEffectHandles(effectRes)
  {
    this._cachedEffect = effectRes;
    this.usedByCurrentTechnique = false;
    if (!this.name || !effectRes) return;

    const resource = effectRes.GetResource(this.name);
    if (resource)
    {
      this._resourceType = resource.type;
      this.usedByCurrentTechnique = true;
    }
    else if (effectRes.GetConstant(this.name))
    {
      this.usedByCurrentTechnique = true;
      this._resourceType = Tr2EffectResource.Type.TEXTURE_2D;
      this._bindlessColorSpace = Tr2ColorSpace.COLOR_SPACE_LINEAR;

      const annotations = effectRes.GetParameterAnnotations(this.name);
      if (annotations)
      {
        for (let i = 0; i < annotations.length; i++)
        {
          const annotation = annotations[i];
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
   * @param {object} material The material to notify.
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
   * @param {object} material The material to stop notifying.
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
   * @adapted Ours: no reference counts, so residency is timed and this renews what the parameter binds; Carbon has no such method.
   */
  KeepAlive()
  {
    const resource = BeClasses.DynamicCast(this.resource, IBlueResource);
    if (resource)
    {
      resource.KeepAlive();
    }
    else
    {
      const deviceResource = BeClasses.DynamicCast(this.resource, Tr2DeviceResource);
      if (deviceResource) deviceResource.KeepAlive();
    }

    const lowRes = BeClasses.DynamicCast(this._lowResResource, IBlueResource);
    if (lowRes) lowRes.KeepAlive();
  }

  /**
   * Marks used textures and constant buffers dirty on each owning material.
   *
   * @adapted Runs when the slot is given another texture. Carbon also runs it on each texture-change event and first refreshes m_cachedTexture (TriTextureParameter.cpp:384-391); ours keeps no copy and reads the current texture at each bind.
   * @carbon
   */
  OnTextureChanged()
  {
    const materials = this._materials;
    for (let i = 0; i < materials.length; i++)
    {
      const material = materials[i];
      material.ResourceChanged();
      material.MarkConstantBuffersDirty();
    }
  }

  /**
   * JS convenience: raw values this parameter class claims for map-form inference.
   *
   * @param {*} value The raw value.
   * @returns {boolean} Whether it is a string.
   */
  static isValue(value)
  {
    return typeof value === "string";
  }

}

// Exact identities from TriTextureParameter_Blue.cpp; no exposure chain.
