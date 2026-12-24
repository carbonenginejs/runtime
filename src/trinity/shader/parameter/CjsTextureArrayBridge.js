import { meta } from "#schema";
// Not Carbon: the texture-array bridge is ours, a deliberate extension
// served at `dynamic:/texturearray`.
//
// WebGL2 has sixteen texture units, so a browser container merges a family of
// maps (Detail1Map..Detail3Map) into one texture at the register of the first,
// and the pass records the members (`Tr2EffectResource.arrayLayers`). The
// effect keeps its named parameters - SOF and skins set them by name - and this
// stands in the merged register's slot: it reads the members' current paths
// and binds the one texture made from them.
import { Tr2ColorSpace } from "#consts/render-context";
import { TextureArrayPrefix, TexturePackPrefix } from "#trinity/resources";
import { blue } from "#blue";
import { ResourceFlags } from "./ITr2EffectValue.js";
import { RealizeTexture } from "../../core/Tr2ImageIOHelpers.js";

/** Binds one merged register from its member texture parameters, named in layer order. */
export class CjsTextureArrayBridge
{
  /** The effect whose named parameters are the members. */
  _effect = null;

  /** Member parameter names, layer (or channel) 0 first. */
  _members = null;

  /** The dynamic path prefix: a texture array, or a texture pack when the members are channels of one 2D texture. */
  _prefix = "";

  /** The merged texture's path, last built from the members' paths. */
  _path = null;

  /** The merged texture resource for _path. */
  _resource = null;

  /**
   * @param {object} effect The effect whose named parameters are the members.
   * @param {string[]} members Member parameter names, layer (or channel) 0 first.
   * @param {boolean} packed Whether the members are channels of one 2D texture.
   */
  constructor(effect, members, packed)
  {
    this._effect = effect;
    this._members = members;
    this._prefix = packed ? TexturePackPrefix : TextureArrayPrefix;
  }

  /**
   * The merged texture's path from the members' current paths, or null while
   * any member has none: a merge of fewer maps than the shader samples is a
   * different texture, not a smaller one.
   *
   * @returns {string|null} A `dynamic:/texturearray/` or `dynamic:/texturepack/` path.
   */
  GetResourcePath()
  {
    const paths = [];

    const members = this._members;
    for (let i = 0; i < members.length; i++)
    {
      const name = members[i];
      const resource = this._effect.GetResourceByName(name);
      if (resource === null || !resource.resourcePath) return null;
      paths.push(resource.resourcePath);
    }

    return this._prefix + paths.join(";");
  }



  /**
   * The merged texture resource. Re-resolved when a member's path changed: a
   * different string is a different cached texture, and nothing is mutated.
   *
   * @implemented
   * @returns {object|null} The resource, or null while a member has no path.
   */
  GetResource()
  {
    const path = this.GetResourcePath();

    if (path !== this._path)
    {
      this._path = path;
      this._resource = path ? blue.resMan.GetResource(path) : null;
      // A one-shot promise leaves no persistent target on the shared resource.
      if (this._resource && !this._resource.IsPrepared())
      {
        const resource = this._resource;
        const complete = () =>
        {
          if (resource === this._resource && !this._effect.IsDestructed()) this._effect.ResourceChanged();
        };
        blue.resMan.Ready(resource).then(complete, complete);
      }
    }

    return this._resource;
  }

  /**
   * Binds the merged texture as a direct SRV, using the AL placeholder until prepared.
   * @param {number} stage Shader stage.
   * @param {number} registerIndex Merged register.
   * @param {number} flags ResourceFlags word.
   * @param {Tr2RenderContext} renderContext Binding and texture realization context.
   * @returns {void}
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
}

meta.define("CjsTextureArrayBridge")(CjsTextureArrayBridge);

