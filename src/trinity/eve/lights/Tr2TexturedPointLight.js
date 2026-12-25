// Source: trinity/trinity/Lights/Tr2TexturedPointLight.h
// Source: trinity/trinity/Lights/Tr2TexturedPointLight.cpp
// Source: trinity/trinity/Lights/Tr2TexturedPointLight_Blue.cpp
import { exposure as be } from "#be";
import { IsMatch, IInitialize, INotify } from "#blue";
import { meta, type } from "#schema";
import { blue } from "#blue";
import { color } from "#math/color";
import { Tr2Light } from "./Tr2Light.js";
import { Tr2PointLight } from "./Tr2PointLight.js";


/**
 * Point light that projects a texture, adding the texture path and its resolved
 * resource to the point-light attribute set and updating dynamically.
 */
@be.define({
  name: "Tr2TexturedPointLight",
  // Tr2TexturedPointLight.h:10-11: the C++ base list, in Carbon's order.
  inherit: [ Tr2PointLight ],
  // Tr2TexturedPointLight_Blue.cpp:11-51, in Carbon's order. The table does not chain,
  // so it maps the point light's rows again, and so does this one.
  interfaces: [ Tr2Light, IInitialize, INotify ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "flags", be.READWRITE | be.PERSIST, "trinity.Tr2LightFlags" ],
    [ be.ATTR, "position", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "boneIndex", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "radius", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "innerRadius", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "color", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "brightness", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "noiseAmplitude", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "noiseFrequency", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "noiseOctaves", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "texturePath", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "texture", be.READ ],
    [ be.ATTR_CHOOSER, "lightingQuality", be.READWRITE | be.PERSIST | be.NOTIFY, "trinity.LightingQualityFilter" ],
    [ be.ATTR_CHOOSER, "castsShadows", be.READWRITE | be.PERSIST | be.NOTIFY | be.ENUM, "trinity.PerLightShadowSetting" ],
    [ be.ATTR_CHOOSER, "reflectionMode", be.READWRITE | be.PERSIST | be.NOTIFY, "trinity.ReflectionQualityFilter" ],
    [ be.ATTR, "isVolumetric", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "scaleBrightness", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "lightProfilePath", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "lightProfile", be.READ ]
  ],
  ui: {
    noiseAmplitude: {
      group: "Noise"
    },
    noiseFrequency: {
      group: "Noise"
    },
    noiseOctaves: {
      group: "Noise"
    },
    color: {
      srgb: false
    },
    lightProfilePath: {
      widget: "filepath",
      fileFilter: "ies"
    },
    boneIndex: {
      widget: "boneindex"
    }
  }
})
export class Tr2TexturedPointLight extends Tr2PointLight
{
  /** m_texture (TriTextureResPtr) [READ] */
  @type.object.ref("TriTextureRes")
  @meta.ui({
    group: "Texture"
  })
  texture = null;

  /**
   * m_lightData.texturePath (std::wstring) [READWRITE, PERSIST, NOTIFY]: an attribute over the
   * embedded LightData (Tr2Light.h:100), so an accessor here.
   *
   * @returns {string} The authored texture path.
   */
  @type.wpath("TriTextureRes")
  @meta.ui({
    group: "Texture"
  })
  get texturePath()
  {
    return this._lightData.texturePath;
  }

  /**
   * Writes m_lightData.texturePath.
   *
   * @param {string} value The texture path.
   */
  set texturePath(value)
  {
    this._lightData.texturePath = value;
  }

  /**
   * m_isDynamic (bool): the light updates itself each frame before it is added (Tr2Light.cpp:129-132); a textured
   * point light sets it (Tr2TexturedPointLight.cpp:12).
   * @carbon
   */
  @type.boolean
  isDynamic = true;

  /** m_type (LIGHT_TYPE): the light's kind, fixed by its class (Tr2Light.h:101). @carbon */
  @type.int32
  @type.enum("trinity.Tr2Light.LIGHT_TYPE")
  type = Tr2Light.POINT_LIGHT;

  /** @carbon */
  _saturation = 1;

  /**
   * Carbon SetSaturation (cpp:37-40); consumed by Update below.
   *
   * @implemented
   * @carbon
   * @param {number} saturation The saturation used by Update.
   */
  SetSaturation(saturation)
  {
    this._saturation = Number(saturation);
  }

  /**
   * Carbon Initialize (cpp:16-23): fetch the texture when a path is
   * authored, then the point-light base. The reach is the process-wide
   * manager read at call time, which is what BeResMan is (blue.resMan).
   *
   * @implemented
   * @carbon
   * @returns {boolean} The point-light base's Initialize result.
   */
  Initialize()
  {
    if (this._lightData.texturePath)
    {
      this.SetTexturePath(this._lightData.texturePath);
    }
    return super.Initialize();
  }

  /**
   * Carbon SetLightData (cpp:25-29): the point light's copy, then the texture
   * is refetched from the new data's path.
   *
   * @implemented
   * @param {LightData} lightData
   * @carbon
   */
  SetLightData(lightData)
  {
    super.SetLightData(lightData);
    this.SetTexturePath(this._lightData.texturePath);
  }

  /**
   * Carbon OnModified (cpp:42–49): texture changes refetch, then forward base.
   *
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   * @param {string} propertyName The changed member's name.
   * @returns {boolean} The point-light base's answer.
   */
  _OnNotifyMember(propertyName)
  {
    if (IsMatch(propertyName, "texturePath")) this.SetTexturePath(this._lightData.texturePath);
    return super._OnNotifyMember(propertyName);
  }

  /**
   * Carbon SetTexturePath (cpp:31-35): null the resource, then refetch.
   *
   * @implemented
   * @param {string} path Texture resource path.
   * @carbon
   */
  SetTexturePath(path)
  {
    this.texture = null;
    if (!path) return;
    this.texture = blue.resMan.GetResource(path);
  }

  /**
   * Applies the texture's average colour with the configured saturation.
   * Carbon Update (Tr2TexturedPointLight.cpp:51-57); no texture leaves the colour unchanged.
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  Update()
  {
    if (!this.texture) return;
    color.saturate(this._lightData.color, this.texture.GetAverageColor(), this._saturation);
  }
}

