import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { meta, type } from "#schema";
import { blue, EnumRegistrationType } from "#blue";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { EveSOFDataHullBannerLight } from "./EveSOFDataHullBannerLight.js";

/** Defines a banner's usage, bone-relative transform, visibility, optional light override, aspect ratio, and flat or curved presentation. */
@be.define({
  name: "EveSOFDataHullBanner",
  // EveSOFData.h:984-985: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveSOFData_Blue.cpp:665-684, in Carbon's order.
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "usage", be.READWRITE | be.PERSIST | be.ENUM, "trinity.EveSOFDataHullBanner.Usage" ],
    [ be.ATTR, "visibilityGroup", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "position", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "scaling", be.PERSISTONLY, "_scaling" ],
    [ be.PROP, "scaling" ],
    [ be.ATTR, "rotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "angleX", be.PERSISTONLY, "_angleX" ],
    [ be.PROP, "angleX" ],
    [ be.ATTR, "angleY", be.PERSISTONLY, "_angleY" ],
    [ be.PROP, "angleY" ],
    [ be.ATTR, "lightOverride", be.READ | be.PERSIST ],
    [ be.ATTR, "boneIndex", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "maintainAspectRatio", be.READWRITE ]
  ]
})
export class EveSOFDataHullBanner extends IRoot
{

  /** @carbon */
  static Usage = {
    ALLIANCE_LOGO: 0,
    CORP_LOGO: 1,
    CEO_PORTRAIT: 2,
    VERTICAL_BANNER: 3,
    HORIZONTAL_BANNER: 4,
    TARGET_SYSTEM_ALLIANCE_LOGO: 5,
    TARGET_SYSTEM_VERTICAL_BANNER: 6,
    TARGET_SYSTEM_HORIZONTAL_BANNER: 7,
    TARGET_SYSTEM_INFO_0: 8,
    TARGET_SYSTEM_INFO_1: 9,
    TARGET_SYSTEM_INFO_2: 10,
    TARGET_SYSTEM_INFO_3: 11,
    TARGET_SYSTEM_INFO_4: 12,
    TARGET_SYSTEM_STATUS: 13,
    CURRENT_SYSTEM_ALLIANCE_LOGO: 14,
    CURRENT_SYSTEM_VERTICAL_BANNER: 15,
    CURRENT_SYSTEM_HORIZONTAL_BANNER: 16,
    PUBLICITY_POSTER: 17,
    PUBLICITY_PORTRAIT: 18,
    RECRUITMENT_INFORMATION_0: 19,
    RECRUITMENT_INFORMATION_1: 20,
    RECRUITMENT_INFORMATION_2: 21,
    RECRUITMENT_INFORMATION_3: 22,
    RECRUITMENT_INFORMATION_4: 23,
    _USAGE_COUNT: 24
  };

  /**
   * m_usage (Usage - enum Usage) [READWRITE, PERSIST, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue.cpp:669); chooser EveSOFDataHullBannerUsageChooser (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue.cpp:554).
   */
  @type.int32
  @type.enum("trinity.EveSOFDataHullBanner.Usage")
  usage = 3;

  /** m_boneIndex (int32_t) [READWRITE, PERSIST] */
  @type.int32
  @meta.ui({
    widget: "boneindex"
  })
  boneIndex = -1;

  /**
   * m_scaling (Vector3), persisted under its exposed name by
   * MAP_ATTRIBUTE "scaling" PERSISTONLY (EveSOFData_Blue.cpp:672).
   * Readers write it directly, bypassing the aspect-ratio correction.
   * Carbon: EveSOFDataHullBanner::m_scaling (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:1041); MAP_ATTRIBUTE (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue.cpp:672).
   */
  @type.vec3
  _scaling = vec3.fromValues(1, 1, 1);

  /**
   * Carbon MAP_PROPERTY "scaling" over GetScaling/SetScaling
   * (EveSOFData_Blue.cpp:673): the getter returns a copy, and the setter
   * corrects one axis to keep the usage's target aspect ratio.
   *
   * @implemented
   * @returns {vec3} A copy of the scale.
   */
  @type.vec3
  get scaling()
  {
    return this.GetScaling();
  }

  /**
   * Stores the scale and corrects one axis when aspect preservation is on.
   *
   * @implemented
   * @param {vec3} value The new scale.
   */
  set scaling(value)
  {
    this.SetScaling(value);
  }

  /**
   * m_angleX (float), persisted under its exposed name by
   * MAP_ATTRIBUTE "angleX" PERSISTONLY (EveSOFData_Blue.cpp:675).
   * Readers write it directly, bypassing the aspect-ratio correction.
   * Carbon: EveSOFDataHullBanner::m_angleX (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:1045); MAP_ATTRIBUTE (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue.cpp:675).
   */
  @type.float32
  _angleX = 0;

  /**
   * Carbon MAP_PROPERTY "angleX" over GetAngleX/SetAngleX
   * (EveSOFData_Blue.cpp:676): the horizontal curve angle; the setter
   * rescales the vertical axis when aspect preservation is on.
   *
   * @implemented
   * @returns {number} The horizontal curve angle, in degrees.
   */
  @type.float32
  get angleX()
  {
    return this.GetAngleX();
  }

  /**
   * Stores the horizontal curve angle and rescales the vertical axis when aspect preservation is on.
   *
   * @implemented
   * @param {number} value The horizontal curve angle, in degrees.
   */
  set angleX(value)
  {
    this.SetAngleX(value);
  }

  /**
   * m_angleY (float), persisted under its exposed name by
   * MAP_ATTRIBUTE "angleY" PERSISTONLY (EveSOFData_Blue.cpp:677).
   * Readers write it directly, bypassing the aspect-ratio correction.
   * Carbon: EveSOFDataHullBanner::m_angleY (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:1046); MAP_ATTRIBUTE (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue.cpp:677).
   */
  @type.float32
  _angleY = 0;

  /**
   * Carbon MAP_PROPERTY "angleY" over GetAngleY/SetAngleY
   * (EveSOFData_Blue.cpp:678): the vertical curve angle; the setter
   * rescales the horizontal axis when aspect preservation is on.
   *
   * @implemented
   * @returns {number} The vertical curve angle, in degrees.
   */
  @type.float32
  get angleY()
  {
    return this.GetAngleY();
  }

  /**
   * Stores the vertical curve angle and rescales the horizontal axis when aspect preservation is on.
   *
   * @implemented
   * @param {number} value The vertical curve angle, in degrees.
   */
  set angleY(value)
  {
    this.SetAngleY(value);
  }

  /** m_lightOverride (EveSOFDataHullBannerLightPtr) [READ, PERSIST] */
  @type.object.ref("EveSOFDataHullBannerLight")
  lightOverride = new EveSOFDataHullBannerLight();

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /** m_position (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  position = vec3.create();

  /** m_rotation (Quaternion) [READWRITE, PERSIST] */
  @type.quat
  rotation = quat.create();

  /** m_maintainAspectRatio (bool) [READWRITE] */
  @type.boolean
  maintainAspectRatio = true;

  /** m_visibilityGroup (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  @meta.ui({
    widget: "visibilitygroup"
  })
  visibilityGroup = "primary";

  /**
   * Maps the banner usage to its authored width-to-height target, defaulting
   * unknown usages to square.
   *
   * @returns {number} 0.25 for vertical banners, 3/4 for the publicity poster, 4 for horizontal banners and
   *   the target system status, 1 for any other usage.
   * @carbon
   */
  GetTargetAspectRatio()
  {
    const { Usage } = EveSOFDataHullBanner;
    switch (this.usage)
    {
      case Usage.VERTICAL_BANNER:
      case Usage.TARGET_SYSTEM_VERTICAL_BANNER:
      case Usage.CURRENT_SYSTEM_VERTICAL_BANNER:
        return 0.25;
      case Usage.PUBLICITY_POSTER:
        return 3 / 4;
      case Usage.HORIZONTAL_BANNER:
      case Usage.TARGET_SYSTEM_HORIZONTAL_BANNER:
      case Usage.CURRENT_SYSTEM_HORIZONTAL_BANNER:
      case Usage.TARGET_SYSTEM_STATUS:
        return 4;
      default:
        return 1;
    }
  }

  /**
   * Measures the current width-to-height ratio after scaling and horizontal or
   * vertical curvature are applied.
   *
   * @returns {number} The width divided by the height, measured along any curve.
   * @carbon
   */
  GetAspectRatio()
  {
    return EveSOFDataHullBanner.GetBannerAspectRatio({
      position: vec3.create(),
      rotation: quat.create(),
      scaling: this._scaling,
      angleX: this._angleX,
      angleY: this._angleY
    });
  }

  /**
   * Reads the authored horizontal curvature angle in degrees.
   *
   * @returns {number} The horizontal curve angle, in degrees.
   * @carbon
   */
  GetAngleX()
  {
    return this._angleX;
  }

  /**
   * Stores the horizontal curvature angle and adjusts vertical scale when
   * target-ratio preservation is enabled.
   *
   * @param {number} angle The horizontal curve angle, in degrees.
   * @carbon
   */
  SetAngleX(angle)
  {
    this._angleX = angle;
    if (this.maintainAspectRatio)
    {
      this._scaling[1] *= this.GetAspectRatio() / this.GetTargetAspectRatio();
    }
  }

  /**
   * Reads the authored vertical curvature angle in degrees.
   *
   * @returns {number} The vertical curve angle, in degrees.
   * @carbon
   */
  GetAngleY()
  {
    return this._angleY;
  }

  /**
   * Stores the vertical curvature angle and adjusts horizontal scale when
   * target-ratio preservation is enabled.
   *
   * @param {number} angle The vertical curve angle, in degrees.
   * @carbon
   */
  SetAngleY(angle)
  {
    this._angleY = angle;
    if (this.maintainAspectRatio)
    {
      const ratio = this.GetAspectRatio();
      if (ratio !== 0)
      {
        this._scaling[0] *= this.GetTargetAspectRatio() / ratio;
      }
    }
  }

  /**
   * Returns a detached copy of the banner's three-axis scale.
   *
   * @returns {vec3} A copy of the scale.
   * @carbon
   */
  GetScaling()
  {
    return vec3.clone(this._scaling);
  }

  /**
   * Copies a new three-axis scale and corrects one axis to preserve the
   * usage-specific target ratio.
   *
   * @param {vec3} scaling The new scale, copied in.
   * @carbon
   */
  SetScaling(scaling)
  {
    vec3.copy(this._scaling, scaling);
    if (this.maintainAspectRatio)
    {
      const ratio = this.GetAspectRatio();
      if (this.GetTargetAspectRatio() < 1)
      {
        if (ratio !== 0)
        {
          this._scaling[0] *= this.GetTargetAspectRatio() / ratio;
        }
      }
      else
      {
        this._scaling[1] *= ratio / this.GetTargetAspectRatio();
      }
    }
  }

  /**
   * Ported from EveBannerSet::GetBannerAspectRatio
   * (trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveBannerSet.cpp).
   * `banner` carries EveBannerItem's position/rotation/scaling/angleX/angleY.
   *
   * @param {object} banner The banner's `position`, `rotation`, `scaling`, `angleX` and `angleY`.
   * @returns {number} Its width divided by its height: the scale's x over y when flat, otherwise measured along
   *   the curved axis or axes.
   */
  static GetBannerAspectRatio(banner)
  {
    const flatX = banner.angleX <= 0;
    const flatY = banner.angleY <= 0;
    if (flatX && flatY)
    {
      return banner.scaling[0] / banner.scaling[1];
    }
    else if (flatX)
    {
      return EveSOFDataHullBanner._GetVerticalCurvedBannerAspectRatio(banner);
    }
    else if (flatY)
    {
      return EveSOFDataHullBanner._GetHorizontalCurvedBannerAspectRatio(banner);
    }
    return EveSOFDataHullBanner._GetCurvedBannerAspectRatio(banner);
  }

  /**
   * Composes the banner rotation, position, and scaling into the matrix used for
   * curved-length sampling.
   *
   * @param {object} banner The banner's `position`, `rotation` and `scaling`.
   * @returns {mat4} A new matrix from the banner's rotation, position and scaling.
   */
  static _GetBannerTransform(banner)
  {
    return mat4.fromRotationTranslationScale(mat4.create(), banner.rotation, banner.position, banner.scaling);
  }

  /**
   * Samples the vertically curved centerline after world scaling to derive width
   * divided by arc length.
   *
   * @param {object} banner The banner's `position`, `rotation`, `scaling` and `angleY`.
   * @returns {number} The x scale divided by the vertical arc length.
   */
  static _GetVerticalCurvedBannerAspectRatio(banner)
  {
    const transform = EveSOFDataHullBanner._GetBannerTransform(banner);

    const clampedAngleY = Math.max(0, Math.min(banner.angleY, 180));
    const segmentsY = 1 + Math.floor(clampedAngleY / 5);
    const halfAngleY = clampedAngleY / 180 * Math.PI / 2;
    const scaleY = 0.5 / Math.sin(halfAngleY);

    const pos = vec3.create();
    const prevPos = vec3.create();
    const uLength = banner.scaling[0];
    let vLength = 0;

    for (let j = 0; j <= segmentsY; ++j)
    {
      const y = j / segmentsY;
      const angleY = -halfAngleY + y * 2 * halfAngleY;
      const sinAngleY = Math.sin(angleY + Math.PI / 2);
      const cosAngleY = Math.cos(angleY + Math.PI / 2);

      vec3.set(pos, 0, cosAngleY * scaleY, (sinAngleY - 1) * scaleY);
      vec3.transformMat4(pos, pos, transform);
      if (j)
      {
        vLength += vec3.distance(pos, prevPos);
      }
      vec3.copy(prevPos, pos);
    }

    return uLength / vLength;
  }

  /**
   * Samples the horizontally curved centerline after world scaling to derive arc
   * length divided by height.
   *
   * @param {object} banner The banner's `position`, `rotation`, `scaling` and `angleX`.
   * @returns {number} The horizontal arc length divided by the y scale.
   */
  static _GetHorizontalCurvedBannerAspectRatio(banner)
  {
    const transform = EveSOFDataHullBanner._GetBannerTransform(banner);

    const clampedAngleX = Math.max(0, Math.min(banner.angleX, 180));
    const segmentsX = 1 + Math.floor(clampedAngleX / 5);
    const halfAngleX = clampedAngleX / 180 * Math.PI / 2;
    const scaleX = 0.5 / Math.sin(halfAngleX);

    const pos = vec3.create();
    const prevPos = vec3.create();
    let uLength = 0;
    const vLength = banner.scaling[1];

    for (let i = 0; i <= segmentsX; ++i)
    {
      const x = i / segmentsX;
      const angleX = -halfAngleX + x * 2 * halfAngleX;
      const sinAngleX = Math.sin(angleX);
      const cosAngleX = Math.cos(angleX);

      vec3.set(pos, sinAngleX * scaleX, 0, (cosAngleX - 1) * scaleX);
      vec3.transformMat4(pos, pos, transform);
      if (i)
      {
        uLength += vec3.distance(pos, prevPos);
      }
      vec3.copy(prevPos, pos);
    }

    return uLength / vLength;
  }

  /**
   * Samples both curved centerlines with a shared depth radius and returns their
   * arc-length ratio.
   *
   * @param {object} banner The banner's `position`, `rotation`, `scaling`, `angleX` and `angleY`.
   * @returns {number} The horizontal arc length divided by the vertical arc length.
   */
  static _GetCurvedBannerAspectRatio(banner)
  {
    const transform = EveSOFDataHullBanner._GetBannerTransform(banner);

    const clampedAngleX = Math.max(0, Math.min(banner.angleX, 180));
    const clampedAngleY = Math.max(0, Math.min(banner.angleY, 180));
    const segmentsX = 1 + Math.floor(clampedAngleX / 5);
    const segmentsY = 1 + Math.floor(clampedAngleY / 5);
    const halfAngleX = clampedAngleX / 180 * Math.PI / 2;
    const halfAngleY = clampedAngleY / 180 * Math.PI / 2;
    const scaleX = 0.5 / Math.sin(halfAngleX);
    const scaleY = 0.5 / Math.sin(halfAngleY);
    const scaleZ = Math.min(scaleX, scaleY);

    const pos = vec3.create();
    const prevPos = vec3.create();
    let uLength = 0;
    let vLength = 0;

    for (let i = 0; i <= segmentsX; ++i)
    {
      const x = i / segmentsX;
      const angleX = -halfAngleX + x * 2 * halfAngleX;
      const sinAngleX = Math.sin(angleX);
      const cosAngleX = Math.cos(angleX);

      vec3.set(pos, sinAngleX * scaleX, 0, (cosAngleX - 1) * scaleZ);
      vec3.transformMat4(pos, pos, transform);
      if (i)
      {
        uLength += vec3.distance(prevPos, pos);
      }
      vec3.copy(prevPos, pos);
    }

    for (let j = 0; j <= segmentsY; ++j)
    {
      const y = j / segmentsY;
      const angleY = -halfAngleY + y * 2 * halfAngleY;
      const sinAngleY = Math.sin(angleY + Math.PI / 2);
      const cosAngleY = Math.cos(angleY + Math.PI / 2);

      vec3.set(pos, 0, cosAngleY * scaleY, (sinAngleY - 1) * scaleZ);
      vec3.transformMat4(pos, pos, transform);
      if (j)
      {
        vLength += vec3.distance(prevPos, pos);
      }
      vec3.copy(prevPos, pos);
    }

    return uLength / vLength;
  }

}

// Native chooser labels and selection; the enum object retains all C++ members.
// Native chooser quirk: HorizontalBanner's description says "Vertical banner".
blue.enums.Create("trinity.EveSOFDataHullBanner.Usage", EveSOFDataHullBanner.Usage, {
  exposedName: "HullBannerUsage", exposure: EnumRegistrationType.ENUM_REG_ENUM_OBJECT_ON_MODULE,
  chooser: [
    { name: "AllianceLogo", value: EveSOFDataHullBanner.Usage.ALLIANCE_LOGO, description: "Alliance logo" },
    { name: "CorpLogo", value: EveSOFDataHullBanner.Usage.CORP_LOGO, description: "Corporation logo" },
    { name: "CeoPortrait", value: EveSOFDataHullBanner.Usage.CEO_PORTRAIT, description: "Ceo portrait" },
    { name: "VerticalBanner", value: EveSOFDataHullBanner.Usage.VERTICAL_BANNER, description: "Vertical banner" },
    { name: "HorizontalBanner", value: EveSOFDataHullBanner.Usage.HORIZONTAL_BANNER, description: "Vertical banner" },
    { name: "TargetSystemAllianceLogo", value: EveSOFDataHullBanner.Usage.TARGET_SYSTEM_ALLIANCE_LOGO, description: "Target system alliance logo (gates)" },
    { name: "TargetSystemVerticalBanner", value: EveSOFDataHullBanner.Usage.TARGET_SYSTEM_VERTICAL_BANNER, description: "Target system vertical banner (gates)" },
    { name: "TargetSystemHorizontalBanner", value: EveSOFDataHullBanner.Usage.TARGET_SYSTEM_HORIZONTAL_BANNER, description: "Target system horizontal banner (gates)" },
    { name: "TargetSystemInfo0", value: EveSOFDataHullBanner.Usage.TARGET_SYSTEM_INFO_0, description: "Target system information (gates)" },
    { name: "TargetSystemInfo1", value: EveSOFDataHullBanner.Usage.TARGET_SYSTEM_INFO_1, description: "Target system information (gates)" },
    { name: "TargetSystemInfo2", value: EveSOFDataHullBanner.Usage.TARGET_SYSTEM_INFO_2, description: "Target system information (gates)" },
    { name: "TargetSystemInfo3", value: EveSOFDataHullBanner.Usage.TARGET_SYSTEM_INFO_3, description: "Target system information (gates)" },
    { name: "TargetSystemInfo4", value: EveSOFDataHullBanner.Usage.TARGET_SYSTEM_INFO_4, description: "Target system information (gates)" },
    { name: "TargetSystemStatus", value: EveSOFDataHullBanner.Usage.TARGET_SYSTEM_STATUS, description: "Target system status (gates)" },
    { name: "CurrentSystemAllianceLogo", value: EveSOFDataHullBanner.Usage.CURRENT_SYSTEM_ALLIANCE_LOGO, description: "Current system alliance logo (gates)" },
    { name: "CurrentSystemVerticalBanner", value: EveSOFDataHullBanner.Usage.CURRENT_SYSTEM_VERTICAL_BANNER, description: "Current system vertical banner (gates)" },
    { name: "CurrentSystemHorizontalBanner", value: EveSOFDataHullBanner.Usage.CURRENT_SYSTEM_HORIZONTAL_BANNER, description: "Current system horizontal banner (gates)" },
    { name: "PublicityPoster", value: EveSOFDataHullBanner.Usage.PUBLICITY_POSTER, description: "Publicity structure poster" },
    { name: "PublicityPortrait", value: EveSOFDataHullBanner.Usage.PUBLICITY_PORTRAIT, description: "Publicity structure portrait" },
    { name: "RecruitmentInformation0", value: EveSOFDataHullBanner.Usage.RECRUITMENT_INFORMATION_0, description: "Publicity structure recruitment information" },
    { name: "RecruitmentInformation1", value: EveSOFDataHullBanner.Usage.RECRUITMENT_INFORMATION_1, description: "Publicity structure recruitment information" },
    { name: "RecruitmentInformation2", value: EveSOFDataHullBanner.Usage.RECRUITMENT_INFORMATION_2, description: "Publicity structure recruitment information" },
    { name: "RecruitmentInformation3", value: EveSOFDataHullBanner.Usage.RECRUITMENT_INFORMATION_3, description: "Publicity structure recruitment information" },
    { name: "RecruitmentInformation4", value: EveSOFDataHullBanner.Usage.RECRUITMENT_INFORMATION_4, description: "Publicity structure recruitment information" }
  ]
});
