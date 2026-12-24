import { BeClasses } from "#exposure/registry";
// Source: trinity/trinity/Shader/Parameter/Tr2RuntimeTextureParameter.h
// Source: trinity/trinity/Shader/Parameter/Tr2RuntimeTextureParameter.cpp
// Source: trinity/trinity/Shader/Parameter/Tr2RuntimeTextureParameter_Blue.cpp
import { exposure as be } from "#be";
import { IsMatch, INotify, IBlueResource } from "#blue";
import { type } from "#schema";
import { FNV1_INITIAL, hashFnv1Identity } from "#utils/hash";
import { ITriEffectResourceParameter } from "./ITriEffectResourceParameter.js";
import { ResourceFlags } from "./ITr2EffectValue.js";
import { Tr2ColorSpace } from "#consts/render-context";
import { RealizeTexture } from "../../core/Tr2ImageIOHelpers.js";
import { Tr2DeviceResource } from "../../core/device/Tr2DeviceResource.js";


/**
 * A named texture slot fed by a runtime-supplied texture provider rather than an
 * authored res path.
 *
 * No AddUsedTexture override (Tr2RuntimeTextureParameter.cpp:64-70): it lists bindless textures for
 * Tr2Material::GetUsedBindlessTextures (Tr2Material.cpp:372-404), which is not ported, so nothing would call it.
 */
@be.define({
  name: "Tr2RuntimeTextureParameter",
  // Tr2RuntimeTextureParameter.h:9-10: the C++ base list, in Carbon's order.
  inherit: [ ITriEffectResourceParameter, INotify ],
  // Tr2RuntimeTextureParameter_Blue.cpp:11-21, in Carbon's order.
  interfaces: [ ITriEffectResourceParameter, INotify ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "texture", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "uavMipLevel", be.READWRITE | be.PERSIST ]
  ]
})
export class Tr2RuntimeTextureParameter extends ITriEffectResourceParameter
{

  /** m_texture (ITr2TextureProviderPtr) [READWRITE, PERSIST, NOTIFY] */
  @type.object.ref("ITr2TextureProvider")
  texture = null;

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  name = "";

  /** m_uavMipLevel (uint32_t) [READWRITE, PERSIST] */
  @type.uint32
  uavMipLevel = 0;

  /** @carbon */
  _materials = [];

  /**
   * Assigns name, texture provider and UAV mip level together, notifying only
   * when at least one of them actually changed; returns whether it did.
   *
   * @implemented
   * @param {string} name The shader resource name.
   * @param {ITr2TextureProvider|null} texture The texture provider.
   * @param {number} [uavMipLevel] The mip level used when bound as an unordered-access view.
   * @returns {boolean} Whether any of the three changed.
   */
  Create(name, texture, uavMipLevel = 0)
  {
    const nextName = String(name);
    const nextMipLevel = uavMipLevel >>> 0;
    const changed = this.name !== nextName || this.texture !== texture || this.uavMipLevel !== nextMipLevel;
    if (!changed)
    {
      return false;
    }
    this.name = nextName;
    this.texture = texture;
    this.uavMipLevel = nextMipLevel;
    this.OnModified("texture");
    return true;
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
   * Carbon Tr2RuntimeTextureParameter::GetHashValue (cpp:96-99): a content hash over the texture provider.
   *
   * Fix (Tr2RuntimeTextureParameter.cpp:98; Carbon known defect CE-402): Carbon passes the provider pointer as the
   * data to hash, so it hashes the provider object's first pointer-size bytes, its vtable pointer: every provider of
   * one class hashes the same, so effects that differ only in their provider hash alike, and a null provider is
   * dereferenced; the port hashes the provider itself, and a null provider hashes as 0.
   *
   * @adapted JavaScript has no object addresses; a stable identity number for the provider stands in for its pointer.
   *   Fixes Carbon known defect CE-402: each provider hashes apart.
   * @param {number} [startingHash] The hash to continue from; the FNV-1 initial value by default.
   * @returns {number} The hash.
   * @carbon
   */
  GetHashValue(startingHash = FNV1_INITIAL)
  {
    return hashFnv1Identity(this.texture, startingHash);
  }

  /**
   * Notifies attached materials when the texture provider changes.
   *
   * @param {string} propertyName The changed member's name.
   * @returns {boolean} True.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(propertyName)
  {
    if (IsMatch(propertyName, "texture")) this._NotifyResourceChanged();
    return true;
  }

  /**
   * Carbon caches the reflected resource type to choose a renderer fallback.
   *
   * @notImplemented The browser AL currently supplies its own placeholders.
   * @param {object|null} _effectRes The shader to resolve against; unused.
   * @carbon
   */
  RebuildEffectHandles(_effectRes)
  {
  }

  /**
   * Binds the provider's sampled texture with the requested color space.
   * Carbon: SetSrv (trinity/Shader/Parameter/Tr2RuntimeTextureParameter.cpp:30-46, 1bcd480b).
   * @adapted A prepared texture resource the device could not make in its prepare is made on first bind. An empty handle selects the browser AL placeholder.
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

    renderContext.SetSrv__TextureAL(stage, registerIndex, this._Texture(renderContext), colorSpace);
  }

  /**
   * The provider's texture, realized through the context if it is a resource that has loaded but not yet been created; null otherwise.
   *
   * @implemented
   * @param {object|null} renderContext Context used for deferred device realization.
   * @returns {object|null} Native AL texture or null until available.
   */
  _Texture(renderContext)
  {
    const provider = this.texture;

    if (!provider) return null;

    const texture = provider.GetTexture();
    // Only a cached resource can be realized; Carbon's BlueCastPtr to a
    // resource, as in KeepAlive below.
    const resource = BeClasses.DynamicCast(provider, IBlueResource);

    if (texture || !renderContext || !resource) return texture;

    return RealizeTexture(resource, renderContext);
  }

  /**
   * Binds the provider's texture as a UAV at the configured mip, or clears it when absent.
   * Carbon: SetUav (trinity/Shader/Parameter/Tr2RuntimeTextureParameter.cpp:49-62, 1bcd480b).
   * @adapted Null represents the native empty Tr2TextureAL handle.
   * @param {number} stage Shader stage.
   * @param {number} registerIndex Destination register.
   * @param {Tr2RenderContext} renderContext Binding context.
   * @returns {void}
   * @carbon
   */
  SetUav(stage, registerIndex, renderContext)
  {
    const texture = this.texture ? this.texture.GetTexture() : null;
    if (texture)
    {
      renderContext.SetUav__TextureAL(stage, registerIndex, texture, this.uavMipLevel);
    }
    else
    {
      renderContext.SetUav__TextureAL(stage, registerIndex, null);
    }
  }

  /**
   * Swaps the texture provider and notifies owners; returns false when it is
   * already the same object.
   *
   * @implemented
   * @param {ITr2TextureProvider|null} texture The texture provider.
   * @returns {boolean} Whether the provider changed.
   * @carbon
   */
  SetTextureProvider(texture)
  {
    if (this.texture === texture)
    {
      return false;
    }
    this.texture = texture;
    this.OnModified("texture");
    return true;
  }

  /**
   * The attached provider, or null; this package holds the reference but never
   * resolves or uploads it.
   *
   * @implemented
   * @returns {ITr2TextureProvider|null} The provider, or null.
   * @carbon
   */
  GetTextureProvider()
  {
    return this.texture;
  }

  /**
   * Sets the mip level to use when this texture is bound as an unordered-access
   * view, coerced to uint32.
   *
   * @implemented
   * @param {number} mipLevel The mip level.
   * @carbon
   */
  SetUavMipLevel(mipLevel)
  {
    this.uavMipLevel = mipLevel >>> 0;
  }

  /**
   * Registers a material to be notified when this parameter changes;
   * duplicates are ignored.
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
   * Renew the bound provider when it is a cached resource - the SSAO lookup
   * table, say - so the material using it does not lose it to an idle purge
   * (`ITriEffectResourceParameter.KeepAlive`, called by `Tr2Effect.IsGood`).
   *
   * Ours, like TriTextureParameter's: Carbon's resources are reference counted.
   * The cast is to a resource as Carbon's `BlueCastPtr` does. A provider that is
   * not one but owns device objects - a render target or depth stencil - is a
   * Tr2DeviceResource and is renewed as one; a texture reference is neither and
   * holds nothing to renew.
   *
   * @adapted Ours: no reference counts, so residency is timed and this renews what the parameter binds; Carbon has no such method.
   */
  KeepAlive()
  {
    const resource = BeClasses.DynamicCast(this.texture, IBlueResource);
    if (resource)
    {
      resource.KeepAlive();
      return;
    }

    const deviceResource = BeClasses.DynamicCast(this.texture, Tr2DeviceResource);
    if (deviceResource) deviceResource.KeepAlive();
  }

  /**
   * Removes the material from future texture-change notifications.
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
   * Notifies attached materials of a resource change (Tr2RuntimeTextureParameter.cpp:17-27).
   *
   * @returns {void}
   */
  _NotifyResourceChanged()
  {
    const materials = this._materials;
    for (let i = 0; i < materials.length; i++)
    {
      const material = materials[i];
      material.ResourceChanged();
    }
  }
}

// Exact identities from Tr2RuntimeTextureParameter_Blue.cpp; no exposure chain.

