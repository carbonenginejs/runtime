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

  @type.string
  channel = "";

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */

  @type.string
  name = "";

  /** @carbon */
  resourceType = 0;

  /** @carbon */
  _materials = [];

  /**
   * The shader resource name the animated texture binds to.
   *
   * @implemented
   * @carbon
   */

  GetParameterName()
  {
    return this.name;
  }

  /**
   * Content hash: the animation object's identity (Carbon hashes its pointer).
   *
   * @adapted
   * @carbon
   */

  GetHashValue(startingHash = FNV1_INITIAL)
  {
    return hashFnv1Identity(this.animation, startingHash);
  }

  /**
   * Invalidates each registered material's resource sets on an animation edit.
   *
   * @implemented
   * @carbon
   */

  OnModified(propertyName)
  {
    if (!IsMatch(propertyName, "animation")) return true;
    for (const material of this._materials)
    {
      material.InvalidateResourceSets();
    }
    return true;
  }

  /**
   * Caches the reflected resource type for this name when the shader exposes
   * one, and leaves the previous type in place otherwise; no GPU binding is
   * created.
   *
   * @adapted
   * @carbon
   */

  RebuildEffectHandles(effectRes)
  {
    // Tr2TextureAnimationParameter.cpp:61-69
    const resource = this.name && effectRes ? effectRes.GetResource(this.name) : null;
    if (resource)
    {
      this.resourceType = resource.type ?? this.resourceType;
    }
  }

  /**
   * Binds the animation's current channel texture.
   *
   * Carbon `Tr2TextureAnimationParameter::CopyToResourceSet`.
   *
   * @adapted Uses the runtime texture interface. When no animation is attached,
   *   the native renderer fallback texture is still missing, so this binds null.
   *   This changes missing-texture rendering and remains an implementation gap.
   * @param {object} resourceDesc A `Tr2ResourceSetDescriptionAL`.
   * @param {number} stage A `ShaderType`.
   * @param {number} registerIndex The register.
   * @param {number} [flags] A `ResourceFlags` word; bit 0 is sRGB.
   * @returns {boolean} Whether the slot took the binding.
   * Carbon declaration: Tr2TextureAnimationParameter::CopyToResourceSet (trinity/trinity/Shader/Parameter/Tr2TextureAnimationParameter.h:20).
   */
  CopyToResourceSet(resourceDesc, stage, registerIndex, flags = 0)
  {
    const colorSpace = (flags & ResourceFlags.RESOURCE_FLAG_SRGB)
      ? Tr2ColorSpace.COLOR_SPACE_SRGB
      : Tr2ColorSpace.COLOR_SPACE_LINEAR;

    return resourceDesc.SetSrv__TextureAL(stage, registerIndex, this.GetTexture(), colorSpace);
  }

  /**
   * Always false, and Carbon's is too: an animated texture is sampled, never
   * written, so it has no unordered-access binding.
   *
   * @implemented
   * @returns {boolean} False, always.
   * Carbon declaration: Tr2TextureAnimationParameter::ApplyUav (trinity/trinity/Shader/Parameter/Tr2TextureAnimationParameter.h:25).
   */
  ApplyUav()
  {
    return false;
  }

  /**
   * Registers one material occurrence for animation-reference invalidation.
   *
   * @implemented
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
   * @adapted
   * @carbon
   */

  GetTexture()
  {
    return this.animation ? this.animation.GetTexture(this.channel) : null;
  }

}

// Exact identities from Tr2TextureAnimationParameter_Blue.cpp; no exposure chain.
