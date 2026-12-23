import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import "#consts/trinity";
import { type } from "#schema";
import { blue, EnumRegistrationType, BlueList } from "#blue";
import { Tr2Lod } from "#consts/trinity";
import { EveSOFDataTexture } from "./EveSOFDataTexture.js";
import { BlueStructureList } from "#exposure/BlueStructureList";
import { EveSofDataMeshInstance } from "./EveSofDataMeshInstance.js";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";

/** Defines instanced-mesh geometry, shader, display and LOD policy, textures, and instance transforms. */
@be.define({
  name: "EveSOFDataInstancedMesh",
  // EveSOFData.h:123-124: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveSOFData_Blue2.cpp:65-74, in Carbon's order.
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "lowestLodVisible", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "displayModifier", be.READWRITE | be.PERSIST | be.ENUM, "trinity.EveSOFDataInstancedMesh.DisplayQualityModifier" ],
    [ be.ATTR, "geometryResPath", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "instances", be.READ | be.PERSIST ],
    [ be.ATTR, "shader", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "textures", be.READ | be.PERSIST ]
  ]
})

export class EveSOFDataInstancedMesh extends IRoot
{
  /** Tr2Lod (Tr2LodResource.h:7). */
  static Tr2Lod = Tr2Lod;


  /**
   * m_displayModifier (DisplayQualityModifier - enum DisplayQualityModifier) [READWRITE, PERSIST, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue2.cpp:70); chooser DisplayFlagModifierChooser (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue2.cpp:52).
   */
  @type.int32
  @type.enum("trinity.EveSOFDataInstancedMesh.DisplayQualityModifier")
  displayModifier = 5;

  /** m_instances (PEveSofDataMeshInstanceStructureList) [READ, PERSIST] */
  @type.structList("EveSofDataMeshInstance")
  instances = new BlueStructureList(EveSofDataMeshInstance);

  /** m_textures (PEveSOFDataTextureVector) [READ, PERSIST] */
  @type.list("EveSOFDataTexture")
  textures = new BlueList();

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  name = "";

  /** m_lowestLodVisible (Tr2Lod - enum Tr2Lod) [READWRITE, PERSIST, ENUM] */
  @type.int32
  @type.enum("trinity.Tr2Lod")
  lowestLodVisible = 0;

  /** m_geometryResPath (std::string) [READWRITE, PERSIST] */
  @type.path("TriGeometryRes")
  geometryResPath = "";

  /** m_shader (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  shader = "";

  /** @carbon */
  static DisplayQualityModifier = {
    SHADER_LOW: 0,
    SHADER_LOWMID: 1,
    SHADER_MED: 2,
    SHADER_HIGHMID: 3,
    SHADER_HIGH: 4,
    SHADER_ALL: 5
  };

  /** Scratch for `getData`, whose matrix and points are read into plain arrays before it returns. */
  static scratch = { mat4_0: mat4.create(), vec3_0: vec3.create(), vec3_1: vec3.create() };

  /**
   * The mesh as Carbon's data manager keeps it (HullInstancedMesh, EveSOFDataMgr.cpp:1112-1151): each instance's
   * transform packed into three rows, the last-frame rows equal to them, the bounds of every instance's scaled box, and
   * the textures keyed by name.
   *
   * Ours: Carbon's data manager stores this in its prepared copy; ours reads the mesh's own record.
   * @param {EveSOFDataInstancedMesh} mesh The mesh record.
   * @returns {object} The mesh's name, lowestLodVisible, displayModifier, geometryResPath, shader, textures, instances
   *   and bounds.
   */
  static getData(mesh)
  {
    const scratch = EveSOFDataInstancedMesh.scratch, mat4_0 = scratch.mat4_0;
    const vec3_0 = scratch.vec3_0, vec3_1 = scratch.vec3_1;
    const bounds = createEmptyBounds();
    const instances = [];
    for (let index = 0; index < mesh.instances.length; index++)
    {
      const item = mesh.instances[index];
      const matrix = mat4.fromRotationTranslationScale(mat4_0, item.rotation, item.translation, item.scaling);
      // Bug (EveSOFDataMgr.cpp:1126, :1137; Carbon known defect CE-352): Carbon transforms the box by the matrix it
      // transposed for the shader rows, so the box loses the translation and inverts the rotation. Not reproduced yet:
      // ours transforms by the untransposed matrix.
      includeTransformedScalingBounds(bounds, matrix, item.scaling, vec3_0, vec3_1);
      const transform0 = [ matrix[0], matrix[4], matrix[8], matrix[12] ];
      const transform1 = [ matrix[1], matrix[5], matrix[9], matrix[13] ];
      const transform2 = [ matrix[2], matrix[6], matrix[10], matrix[14] ];
      instances.push({
        transform0,
        transform1,
        transform2,
        lastTransform0: transform0.slice(),
        lastTransform1: transform1.slice(),
        lastTransform2: transform2.slice(),
        boneIndex: item.boneIndex | 0
      });
    }
    return {
      name: mesh.name,
      lowestLodVisible: mesh.lowestLodVisible,
      displayModifier: mesh.displayModifier,
      geometryResPath: mesh.geometryResPath,
      shader: mesh.shader,
      textures: EveSOFDataTexture.getTextureDataByName(mesh.textures),
      instances,
      // Bug (EveSOFDataMgr.cpp:1122, :1148; Carbon known defect CE-357): a mesh with no instances keeps Carbon's
      // default box, min +FLT_MAX and max -FLT_MAX. Not reproduced yet: ours gives a zero box at the origin.
      bounds: bounds.populated ? { min: bounds.min, max: bounds.max } : { min: [ 0, 0, 0 ], max: [ 0, 0, 0 ] }
    };
  }

}

function createEmptyBounds()
{
  return {
    min: [ Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY ],
    max: [ Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY ],
    populated: false
  };
}

// Carbon's AxisAlignedBox( -scaling, scaling ) transformed by the instance's matrix and included
// (EveSOFDataMgr.cpp:1135-1137).
function includeTransformedScalingBounds(bounds, matrix, scaling, vec3_0, vec3_1)
{
  const x = Math.abs(scaling[0]), y = Math.abs(scaling[1]), z = Math.abs(scaling[2]);
  // The box's eight corners, one per sign combination.
  for (let corner = 0; corner < 8; corner++)
  {
    vec3.set(vec3_1, corner & 1 ? x : -x, corner & 2 ? y : -y, corner & 4 ? z : -z);
    const point = vec3.transformMat4(vec3_0, vec3_1, matrix);
    for (let axis = 0; axis < 3; axis++)
    {
      bounds.min[axis] = Math.min(bounds.min[axis], point[axis]);
      bounds.max[axis] = Math.max(bounds.max[axis], point[axis]);
    }
  }
  bounds.populated = true;
}

// Native chooser labels and selection; the enum object retains all C++ members.
blue.enums.Create("trinity.EveSOFDataInstancedMesh.DisplayQualityModifier", EveSOFDataInstancedMesh.DisplayQualityModifier, {
  exposedName: "DisplayModifierChooser", exposure: EnumRegistrationType.ENUM_REG_ENUM_OBJECT_ON_MODULE,
  chooser: [
    { name: "None_", value: EveSOFDataInstancedMesh.DisplayQualityModifier.SHADER_ALL, description: "Visible to users with all shader settings" },
    { name: "Medium_and_High", value: EveSOFDataInstancedMesh.DisplayQualityModifier.SHADER_HIGHMID, description: "Visible for users with shader settings on Medium or High" },
    { name: "Low_and_Medium", value: EveSOFDataInstancedMesh.DisplayQualityModifier.SHADER_LOWMID, description: "Visible for users with shader settings on Low or Medium" },
    { name: "High", value: EveSOFDataInstancedMesh.DisplayQualityModifier.SHADER_HIGH, description: "Only visible for users with shader settings on High" },
    { name: "Medium", value: EveSOFDataInstancedMesh.DisplayQualityModifier.SHADER_MED, description: "Only visible for users with shader settings on Medium" },
    { name: "Low", value: EveSOFDataInstancedMesh.DisplayQualityModifier.SHADER_LOW, description: "Only visible for users with shader settings on Low" }
  ]
});
