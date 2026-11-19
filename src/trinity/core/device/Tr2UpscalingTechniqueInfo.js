import { meta } from "#schema";
// Source: trinity/trinity/TriDevice.h
// Source: trinity/trinity/TriDevice.cpp
import { type } from "#schema";
import { UpscalingSetting, UpscalingTechnique } from "#consts/render-context";
import "#consts/renderContext/upscaling";


/**
 * One device-reported upscaling technique and the quality settings and frame
 * generation support available for it. Carbon declares this as a structure-list
 * value, not an IRoot class; registration supplies its record schema without
 * inventing a native query interface. Defaults match the device fallback record.
 * Native 64-bit size 12; field names, offsets and storage types:
 * Tr2UpscalingTechniqueInfoDefinition (trinity/trinity/TriDevice.cpp:98-103),
 * installed on TriDevice::m_supportedUpscalingTechniques (TriDevice.cpp:179).
 * Each definition field is a meta.mapAttribute row: Carbon's definition carries
 * no edit flags, and its readers and writers take every field
 * (blue/src/DictReader.cpp:586-587, YamlWriter::WriteStructureList).
 *
 * @carbon
 */
@meta.define({
  name: "Tr2UpscalingTechniqueInfo",
  members: [
    [ meta.ATTR, "technique", meta.READWRITE ],
    [ meta.ATTR, "supportedSettings", meta.READWRITE ],
    [ meta.ATTR, "framegeneration", meta.READWRITE ]
  ]
})
@meta.struct.define({ size: 12 })
export class Tr2UpscalingTechniqueInfo
{
  /**
   * Quality-setting flags used to interpret supportedSettings.
   * @type {typeof UpscalingSetting}
   */
  static UpscalingSetting = UpscalingSetting;

  /**
   * Technique identifiers used by device capability records.
   * @type {typeof UpscalingTechnique}
   */
  static UpscalingTechnique = UpscalingTechnique;

  /**
   * Tr2UpscalingTechniqueInfo::technique.
   *
   * Upscaling technique identified by this capability record.
   * @type {number}
   * @carbon
   */
  @meta.struct.UINT32_1(0)
  @type.enum("trinity.Tr2UpscalingAL.Technique")
  technique = 0;

  /**
   * Tr2UpscalingTechniqueInfo::supportedSettings.
   *
   * Bitmask of quality settings supported by this technique.
   * @type {number}
   * @carbon
   */
  @meta.struct.UINT32_1(4)
  @type.enum("trinity.Tr2UpscalingAL.Setting")
  supportedSettings = 0;

  /**
   * Blue structure field `framegeneration` (C++ member `framegen`).
   *
   * Whether this technique supports frame generation.
   * @type {boolean}
   */
  @meta.struct.BOOL8_1(8)
  framegeneration = false;
}
