// Source: trinity/trinity/Shader/Parameter/Tr2TextureAnimationParameter.h
import { exposure as be } from "#be";
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { IsMatch, INotify } from "#blue";
import { type } from "#schema";
import { Tr2ColorSpace } from "#consts/render-context";
import { FNV1_INITIAL, hashFnv1Identity } from "#utils/hash";
import { ITriEffectResourceParameter } from "./ITriEffectResourceParameter.js";
import { ResourceFlags } from "./ITr2EffectValue.js";

/** Exposes one named channel of a texture animation as a shader resource and invalidates attached materials as it changes. */
@be.define({
  name: "Tr2TextureAnimationParameter",
  // Tr2TextureAnimationParameter.h:10-11: the C++ base list, in Carbon's order.
  inherit: [ ITriEffectResourceParameter, INotify ],
  // Tr2TextureAnimationParameter_Blue.cpp:11-19, in Carbon's order.
  interfaces: [ ITriEffectResourceParameter, INotify ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "channel", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "animation", be.READWRITE | be.PERSIST | be.NOTIFY ]
  ]
})
export class Tr2TextureAnimationParameter extends ITriEffectResourceParameter
{

  /** m_animation (Tr2TextureAnimationPtr) [READWRITE, PERSIST, NOTIFY] */


  @type.object.ref("Tr2TextureAnimation")
  animation = null;

  /** m_channel (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  channel = "";

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  name = "";

  /** @carbon */
  resourceType = 0;

  /** @carbon */
  _materials = [];

  /**
   * The shader resource name the animated texture binds to.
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
   * Content hash: the animation object's identity (Carbon hashes its pointer).
   *
   * @adapted JavaScript has no object address to hash; a stable per-object identity number stands in for the pointer.
   *   Added: startingHash defaults to the FNV-1 initial value, where Carbon's argument is required.
   * @param {number} [startingHash] The hash to continue from; the FNV-1 initial value by default.
   * @returns {number} The hash.
   * @carbon
   */
  GetHashValue(startingHash = FNV1_INITIAL)
  {
    return hashFnv1Identity(this.animation, startingHash);
  }

  /**
   * Notifies each registered material when the animation changes.
   *
   * @param {string} propertyName The changed member's name.
   * @returns {boolean} True.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(propertyName)
  {
    if (!IsMatch(propertyName, "animation")) return true;
    for (const material of this._materials)
    {
      material.ResourceChanged();
    }
    return true;
  }

  /**
   * Caches the reflected resource type for this name when the shader exposes
   * one, and leaves the previous type in place otherwise; no GPU binding is
   * created.
   *
   * @implemented
   * @param {object|null} effectRes The shader to resolve against; null when there is none.
   * @carbon
   */
  RebuildEffectHandles(effectRes)
  {
    // Tr2TextureAnimationParameter.cpp:58-71
    const resource = this.name && effectRes ? effectRes.GetResource(this.name) : null;
    if (resource)
    {
      this.resourceType = resource.type;
    }
  }

  /**
   * Binds the animation's current channel texture with the requested color space.
   * Carbon: SetSrv (trinity/Shader/Parameter/Tr2TextureAnimationParameter.cpp:28-44, 1bcd480b).
   * @adapted An empty handle selects the browser AL placeholder when the channel texture is unavailable.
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

    renderContext.SetSrv__TextureAL(stage, registerIndex, this.GetTexture(), colorSpace);
  }

  /**
   * An animated texture has no unordered-access binding.
   * Carbon: SetUav (trinity/Shader/Parameter/Tr2TextureAnimationParameter.cpp:46-51, 1bcd480b).
   * @implemented
   * @param {number} _stage Shader stage.
   * @param {number} _registerIndex Destination register.
   * @param {Tr2RenderContext} _renderContext Binding context.
   * @returns {void}
   * @carbon
   */
  SetUav(_stage, _registerIndex, _renderContext)
  {
  }

  /**
   * Registers one material occurrence for animation-reference invalidation.
   *
   * @implemented
   * @param {object} material The material to notify.
   * @carbon
   */
  OnAddedToMaterial(material)
  {
    this._materials.push(material);
  }

  /**
   * Removes the first matching material registration, retaining duplicates.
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
   * The animation's texture for this parameter's channel, or null when no
   * animation is attached.
   *
   * @adapted Null represents the native empty Tr2TextureAL handle.
   * @returns {object|null} The channel's texture, or null.
   * @carbon
   */
  GetTexture()
  {
    return this.animation ? this.animation.GetTexture(this.channel) : null;
  }

}

// Exact identities from Tr2TextureAnimationParameter_Blue.cpp; no exposure chain.
