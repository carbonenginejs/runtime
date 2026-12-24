import { meta, type } from "#schema";
import { IRoot } from "#blue";

/**
 * A shared pattern layer definition: its texture, addressing modes and target colour areas.
 * Modelled on: EveSOFDataPatternLayer (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:446-485)
 * Character colour records own pattern colours and placement; the definition has no per-item state.
 */
@meta.define({
    name: "CjsAvatarNextPartDataPatternLayer",
    inherit: [ IRoot ],
    members: [
        [ meta.ATTR, "textureName", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "textureResFilePath", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "projectionTypeU", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "projectionTypeV", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "isTargetMtl1", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "isTargetMtl2", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "isTargetMtl3", meta.READWRITE | meta.PERSIST ],
    ]
})
export class CjsAvatarNextPartDataPatternLayer extends IRoot
{
    /**
     * How the texture is addressed past its edge, in U and in V. Carbon's enum and values
     * (EveSOFDataPatternLayer::ProjectionType, EveSOFData.h:455-460), registered by the runtime's SOF port as
     * `trinity.EveSOFDataPatternLayer.ProjectionType`.
     * - `PROJECTION_REPEAT` (0): repeat the texture.
     * - `PROJECTION_CLAMP` (1): clamp to its edge.
     * - `PROJECTION_BORDER` (2): a border outside it.
     */
    static ProjectionType = Object.freeze({ PROJECTION_REPEAT: 0, PROJECTION_CLAMP: 1, PROJECTION_BORDER: 2 });

    /** The texture's name (`m_textureName`): the game's `pattern` name (`CamoJungle`), or ours (`smiley`). */
    @type.string
    textureName = "";

    /** The texture (`m_textureResFilePath`): the game's live in `res:/graphics/character/patterns/<name>_z.dds`. */
    @type.path("TriTextureRes")
    textureResFilePath = "";

    /** How the texture repeats in U (`m_projectionTypeU`); Carbon's default, repeat. */
    @type.enum("trinity.EveSOFDataPatternLayer.ProjectionType")
    @type.int32
    projectionTypeU = CjsAvatarNextPartDataPatternLayer.ProjectionType.PROJECTION_REPEAT;

    /** How the texture repeats in V (`m_projectionTypeV`). */
    @type.enum("trinity.EveSOFDataPatternLayer.ProjectionType")
    @type.int32
    projectionTypeV = CjsAvatarNextPartDataPatternLayer.ProjectionType.PROJECTION_REPEAT;

    /**
     * Whether the pattern lands on colour area 1, the body of the garment (`m_isTargetMtl1`). The default: every
     * shipped pattern draws on area 1, as patternblit replaces area 1 only.
     */
    @type.boolean
    isTargetMtl1 = true;

    /** Whether it lands on colour area 2, the highlights: an obvious part, not much of it (`m_isTargetMtl2`). */
    @type.boolean
    isTargetMtl2 = false;

    /** Whether it lands on colour area 3, the edging: the trim around parts (`m_isTargetMtl3`). */
    @type.boolean
    isTargetMtl3 = false;

}
