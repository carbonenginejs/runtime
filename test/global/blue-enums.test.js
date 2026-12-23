import assert from "node:assert/strict";
import { test } from "node:test";
import { blue, CjsBlueEnumRegistry, EnumRegistrationType } from "../../npm/dist/blue/index.js";
import { be, type, meta } from "../../npm/dist/blue/exposure/index.js";
import { getEnumName } from "../../npm/dist/blue/exposure/type.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";

import { classRows } from "../support/classRows.js";
import { MarkerTag } from "../support/markerTags.js";
const { fieldRow, rowsOf } = classRows(ClassInfo);
/** A row's enum by the name a registry knows it: a qualified name as declared, else its owner's static under the owner's name. */
const enumIdentityOf = row => row.enumType === null ? null : row.enumType.includes(".") ? row.enumType : `${row.owner.classId}.${row.enumType}`;
/** The enum object a row names: a registered enum, else its owner's static. */
const enumMembersOf = (row, enums) => row.enumType.includes(".") ? enums.GetEnum(row.enumType) : row.owner.ctor[row.enumType];
/** The names of a row's chooser table (MAP_ATTRIBUTE_WITH_CHOOSER), in its order. */
const chooserNamesOf = row => row.chooserTable.map(([ name ]) => name);

test("Blue enum names preserve Carbon chooser order, aliases and partial masks", () =>
{
    const registry = new CjsBlueEnumRegistry();
    const values = { ZERO: 0, A: 1, ALSO_A: 1, B: 2, AB: 3, SIGN: -2147483648, ALL: -1 };
    assert.equal(registry.RegisterEnum("test.Flags", values), values);
    assert.equal(registry.GetEnum("test.Flags"), values);
    assert.ok(Object.isFrozen(values));
    assert.equal(registry.GetNameFromValue("test.Flags", 1), "A | ALSO_A");
    assert.equal(registry.GetNameFromBitmask("test.Flags", 1), "A");
    assert.equal(registry.GetNameFromBitmask("test.Flags", 3), "AB");
    assert.equal(registry.GetNameFromBitmask("test.Flags", 7), "A | ALSO_A | B | AB");
    assert.equal(registry.GetNameFromBitmask("test.Flags", 5), "A | ALSO_A");
    assert.equal(registry.GetNameFromBitmask("test.Flags", 0), "ZERO");
    assert.equal(registry.GetNameFromValue("test.Flags", 0x80000000), "SIGN");
    assert.equal(registry.GetNameFromBitmask("test.Flags", 0x80000001), "A | ALSO_A | SIGN");
    assert.equal(registry.GetNameFromBitmask("test.Flags", 0xffffffff), "ALL");
    assert.throws(() => registry.GetNameFromBitmask("test.Flags", 8), RangeError);
    assert.throws(() => registry.GetNameFromValue("test.Flags", 8), RangeError);
    registry.RegisterEnum("test.NoZero", { A: 1 });
    assert.throws(() => registry.GetNameFromBitmask("test.NoZero", 0), RangeError);
    assert.throws(() => registry.GetEnum("missing"), ReferenceError);
    for (const invalid of [1.5, "1", 1n, NaN, Infinity, 4294967296, -2147483649])
    {
        assert.throws(() => registry.GetNameFromValue("test.Flags", invalid), TypeError);
        assert.throws(() => registry.GetNameFromBitmask("test.Flags", invalid), TypeError);
    }
});

test("enum registration is atomic, idempotent and keeps its own copy of the descriptions", () =>
{
    const registry = new CjsBlueEnumRegistry();
    const values = { A: 1, B: 1 };
    const definition = { members: [{ name: "B", value: 1, description: "Second spelling" }], exposure: 3 };
    registry.RegisterEnum("test.Order", values, definition);
    assert.equal(registry.RegisterEnum("test.Order", values, definition), values);
    definition.members[0].description = "changed outside registry";
    assert.equal(registry.GetNameFromValue("test.Order", 1), "B | A");
    const info = registry.GetEnumInfo("test.Order");
    assert.equal(info.members[0].description, "Second spelling");
    assert.equal(Object.hasOwn(info, "source"), false);
    assert.equal(info.exposure, 3);
    assert.throws(() => registry.RegisterEnum("test.Order", values, definition), /conflicts/);
    const other = { A: 1 };
    assert.throws(() => registry.RegisterEnum("test.Order", other), /conflicts/);
    assert.equal(Object.isFrozen(other), false);
    assert.equal(registry.GetEnumName(other), null);
    assert.throws(() => registry.RegisterEnum("test.Other", values), /canonical name/);
    for (const invalid of [{ 0: "A" }, { A: 1.1 }, { get A() { throw new Error("must not execute"); } }])
    {
        assert.throws(() => registry.RegisterEnum("test.Bad", invalid), TypeError);
        assert.equal(registry.HasEnum("test.Bad"), false);
        assert.equal(Object.isFrozen(invalid), false);
    }
    const untouched = { A: 1 };
    assert.throws(() => registry.RegisterEnum("test.Bad", untouched, { members: [{ name: "A", value: 2 }] }), TypeError);
    assert.equal(Object.isFrozen(untouched), false);
});

test("native choosers preserve exposed names, selected aliases and omitted sentinels", () =>
{
    const registry = new CjsBlueEnumRegistry();
    const values = { TYPE_FIRST: 1, TYPE_MAX: 2, TYPE_NO_OVERWRITE: 2 };
    const chooser = [
        { name: "First", value: 1, description: "First choice" },
        { name: "NoOverwrite", value: 2, description: "Keep existing" }
    ];
    registry.RegisterEnum("test.Chooser", values, { chooser, exposedName: "NativeChooser" });
    assert.equal(registry.GetEnum("test.Chooser"), values);
    assert.equal(registry.GetNameFromValue("test.Chooser", 2), "NoOverwrite");
    assert.equal(registry.GetNameFromBitmask("test.Chooser", 3), "First | NoOverwrite");
    chooser[0].name = "Mutated";
    assert.equal(registry.GetEnumInfo("test.Chooser").chooser[0].name, "First");
    assert.equal(registry.GetEnumInfo("test.Chooser").members.length, 3);
    registry.RegisterEnum("test.Omitted", { A: 1, MAX: 2 }, { chooser: [{ name: "First", value: 1 }] });
    assert.throws(() => registry.GetNameFromValue("test.Omitted", 2), RangeError);
    registry.RegisterEnum("test.Empty", { A: 1 }, { chooser: [] });
    assert.throws(() => registry.GetNameFromValue("test.Empty", 1), RangeError);
    const invalid = { A: 1 };
    assert.throws(() => registry.RegisterEnum("test.InvalidChooser", invalid, { chooser: [{ name: "NoValue", value: 2 }] }), TypeError);
    assert.equal(Object.isFrozen(invalid), false);
    assert.equal(registry.HasEnum("test.InvalidChooser"), false);
});

test("a chooser over an already named enum registers under its own name, and the enum keeps its first", () =>
{
    // Carbon's VarChooser is per member (MAP_ATTRIBUTE_WITH_CHOOSER): two classes choose over one enum with their own labels.
    const registry = new CjsBlueEnumRegistry();
    const values = { NONE: 0, WHITE: 1, OTHER: 2 };
    registry.RegisterEnum("test.Method", values, { chooser: [ { name: "NONE", value: 0 }, { name: "WHITE", value: 1 }, { name: "OTHER", value: 2 } ] });
    assert.equal(registry.RegisterEnum("test.Owner.Chooser", values, { chooser: [ { name: "None", value: 0 }, { name: "White", value: 1 } ] }), values);
    assert.equal(registry.GetEnum("test.Owner.Chooser"), values, "one values object");
    assert.equal(registry.GetEnumName(values), "test.Method", "the enum keeps its first name");
    assert.equal(registry.GetNameFromValue("test.Method", 1), "WHITE");
    assert.equal(registry.GetNameFromValue("test.Owner.Chooser", 1), "White");
    assert.throws(() => registry.GetNameFromValue("test.Owner.Chooser", 2), RangeError, "the chooser's own selection");
    assert.throws(() => registry.RegisterEnum("test.Plain", values), /canonical name/, "a second name with no chooser still throws");
});
test("Blue and schema share registration and resolve qualified fields after registration", () =>
{
    assert.equal(EnumRegistrationType.ENUM_REG_VALUES_ON_MODULE, 1);
    assert.equal(EnumRegistrationType.ENUM_REG_ENUM_OBJECT_ON_MODULE, 2);
    for (const name of ["HasEnum", "GetEnum", "GetEnumInfo", "GetNameFromValue", "GetNameFromBitmask"])
    {
        assert.ok(MarkerTag("CjsBlueEnumRegistry", name));
    }
    // Ours, with no Carbon originator: untagged.
    for (const name of ["RegisterEnum", "GetEnumName"]) assert.equal(MarkerTag("CjsBlueEnumRegistry", name), undefined);
    class Host { mode = 1; }
    meta.decorateField(Host, "mode", type.int32, type.enum("test.LateEnum"));
    meta.define(Host, { name: "RegistryEnumHost", members: [
    [ be.ATTR, "mode", be.PERSIST ]
  ] });
    const values = blue.enums.RegisterEnum("test.LateEnum", { FIRST: 1, SECOND: 2 });
    assert.equal(getEnumName(values), "test.LateEnum");
    // The row names its enum and resolves it when read, so an enum registered after the class is found.
    assert.equal(blue.enums.GetEnum(fieldRow(Host, "mode").enumType), values);
    assert.equal(rowsOf(Host)[0].enumType, "test.LateEnum");
    const host = new Host();
    // Enum members read and write as integers, as Carbon's readers read them
    // (DictReader.cpp ReadValue); member-name import and enumFormat export are
    // dropped.
    blue.classes.graph.SetValues(host, { mode: 2 });
    assert.equal(host.mode, 2);
    class Derived extends Host {}
    assert.equal(blue.enums.GetEnum(rowsOf(Derived)[0].enumType), values);
    class Legacy { static Choice = values; }
    meta.decorateField(Legacy, "mode", type.int32, type.enum("Choice"));
    meta.define(Legacy, { name: "LegacyEnumHost" });
    class LegacyChild extends Legacy {}
    assert.equal(LegacyChild[rowsOf(LegacyChild)[0].enumType], values);
    const facadeValues = { VALUE: 3 };
    blue.enums.Register("test.Facade", facadeValues);
    assert.equal(blue.enums.GetEnum("test.Facade"), facadeValues);
    const wrapper = { Type: { VALUE: 4 } };
    blue.enums.Register("test.Wrapped", wrapper.Type);
    assert.equal(getEnumName(wrapper), "test.Wrapped");
});

test("the SOF blink enum uses one native-owned object through Blue and its static", async () =>
{
    const { EveSOFDataBlinkType } = await import("../../npm/dist/sof/shared/EveSOFDataBlinkType.js");
    const { EveSOFDataHullPlaneSetItem } = await import("../../npm/dist/sof/hull/EveSOFDataHullPlaneSetItem.js");
    const { ClassInfo: DistClassInfo } = await import("../../npm/dist/blue/exposure/ClassInfo.js");
    const schema = classRows(DistClassInfo);
    const { blue: services } = await import("../../npm/dist/blue/index.js");
    const field = schema.rowsOf(EveSOFDataHullPlaneSetItem).find(value => value.enumType === "trinity.EveSOFDataBlinkType.BlinkType");
    assert.ok(field);
    assert.equal(enumMembersOf(field, services.enums), EveSOFDataBlinkType.BlinkType);
    assert.equal(services.enums.GetEnum(enumIdentityOf(field)), EveSOFDataBlinkType.BlinkType);
    assert.equal(services.enums.GetNameFromValue(enumIdentityOf(field), 1), "Blink");
    assert.equal(services.enums.GetEnumInfo(enumIdentityOf(field)).chooser[1].description, "Regular blink");
    assert.equal(services.enums.GetEnumInfo(enumIdentityOf(field)).exposedName, "EveSOFDataBlinkType");
});

test("SOF-owned enum fields resolve native choosers without merging independent types", async () =>
{
    const { ClassInfo: DistClassInfo } = await import("../../npm/dist/blue/exposure/ClassInfo.js");
    const schema = classRows(DistClassInfo);
    const { blue: services } = await import("../../npm/dist/blue/index.js");
    const cases = [
        ["hull", "EveSOFDataHull", "BuildClass", "buildClass", 5],
        ["hull", "EveSOFDataHull", "ImpactEffectType", "impactEffectType", 3],
        ["hull", "EveSOFDataHullBanner", "Usage", "usage", 24],
        ["hull", "EveSOFDataHullBannerSetItem", "Usage", "usage", 24],
        ["hull", "EveSOFDataHullDecalSetItem", "Usage", "usage", 7],
        ["hull", "EveSOFDataHullHazeSet", "HazeType", "hazeType", 2],
        ["hull", "EveSOFDataHullPlaneSet", "Usage", "usage", 4],
        ["pattern", "EveSOFDataPatternLayer", "ProjectionType", "projectionTypeU", 3],
        ["pattern", "EveSOFDataPatternLayer", "ProjectionType", "projectionTypeV", 3],
        ["pattern", "EveSOFDataPatternLayer", "MaterialSource", "materialSource", 6],
        ["pattern", "EveSOFDataPatternLayerProperties", "ProjectionType", "projectionTypeU", 3],
        ["pattern", "EveSOFDataPatternLayerProperties", "ProjectionType", "projectionTypeV", 3],
        ["shared", "EveSOFDataInstancedMesh", "DisplayQualityModifier", "displayModifier", 6],
        ["layout", "EveSOFDataHullExtensionPlacementDistributionMapGraphicSettings", "DisplayQualityModifier", "displayFilter", 6]
    ];
    for (const [folder, name, enumName, member, count] of cases)
    {
        const { [name]: Constructor } = await import(`../../npm/dist/sof/${folder}/${name}.js`);
        const instance = new Constructor();
        const field = schema.fieldRow(Constructor, member);
        const identity = `trinity.${name}.${enumName}`;
        assert.equal(enumIdentityOf(field), identity);
        assert.equal(enumMembersOf(field, services.enums), Constructor[enumName]);
        const info = services.enums.GetEnumInfo(identity);
        if (field.chooserTable !== null) assert.deepEqual(chooserNamesOf(field), info.chooser.map(entry => entry.name));
        assert.equal(info.chooser.length, count);
        // Named values transport remains based on native identifiers, not UI labels.
        const key = Object.keys(Constructor[enumName])[0];
        services.classes.graph.SetValues(instance, { [member]: Constructor[enumName][key] });
        assert.equal(instance[member], Constructor[enumName][key]);
    }
    for (const [first, second] of [
        ["EveSOFDataHullBanner.Usage", "EveSOFDataHullBannerSetItem.Usage"],
        ["EveSOFDataPatternLayer.ProjectionType", "EveSOFDataPatternLayerProperties.ProjectionType"]
    ])
    {
        const a = services.enums.GetEnum(`trinity.${first}`);
        const b = services.enums.GetEnum(`trinity.${second}`);
        assert.deepEqual(a, b);
        assert.notEqual(a, b);
    }
    const display = "trinity.EveSOFDataHullExtensionPlacementDistributionMapGraphicSettings.DisplayQualityModifier";
    assert.equal(services.enums.GetEnum(display).ONLY_REFLECTIONS, 6);
    assert.throws(() => services.enums.GetNameFromValue(display, 6), RangeError);
    assert.equal(services.enums.GetEnumInfo(display).exposedName, undefined);
    assert.throws(() => services.enums.GetNameFromValue("trinity.EveSOFDataHull.BuildClass", 5), RangeError);
    assert.throws(() => services.enums.GetNameFromValue("trinity.EveSOFDataHullBanner.Usage", 24), RangeError);
    assert.equal(services.enums.GetNameFromValue("trinity.EveSOFDataPatternLayer.ProjectionType", 1), "Clamp");
});


test("shared SOF enum fields resolve through Blue with native reflection labels and signed LOD values", async () =>
{
    const { ClassInfo: DistClassInfo } = await import("../../npm/dist/blue/exposure/ClassInfo.js");
    const schema = classRows(DistClassInfo);
    const { blue: services, DictReader } = await import("../../npm/dist/blue/index.js");
    const cases = [
        ["generic", "EveSOFDataGenericHullCategory", "reflectionMode", "ReflectionMode", "trinity.EntityComponents.ReflectionMode"],
        ["hull", "EveSOFDataHullChild", "lowestLodVisible", "Tr2Lod", "trinity.Tr2Lod"],
        ["hull", "EveSOFDataHullChildSetItem", "lowestLodVisible", "Tr2Lod", "trinity.Tr2Lod"],
        ["shared", "EveSOFDataInstancedMesh", "lowestLodVisible", "Tr2Lod", "trinity.Tr2Lod"]
    ];
    for (const [folder, name, member, staticName, identity] of cases)
    {
        const { [name]: Constructor } = await import(`../../npm/dist/sof/${folder}/${name}.js`);
        const field = schema.fieldRow(Constructor, member);
        assert.equal(enumIdentityOf(field), identity);
        assert.equal(enumMembersOf(field, services.enums), services.enums.GetEnum(identity));
        assert.equal(enumMembersOf(field, services.enums), Constructor[staticName]);
        const instance = new Constructor();
        const key = staticName === "Tr2Lod" ? "TR2_LOD_UNSPECIFIED" : "REFLECT_HIGH";
        if (name === "EveSOFDataGenericHullCategory")
        {
            new DictReader().ReadIRoot(instance, { [member]: services.enums.GetEnum(identity)[key] });
        }
        else
        {
            services.classes.graph.SetValues(instance, { [member]: services.enums.GetEnum(identity)[key] });
        }
        assert.equal(instance[member], staticName === "Tr2Lod" ? -1 : 0);
    }
    const reflection = "trinity.EntityComponents.ReflectionMode";
    assert.deepEqual(services.enums.GetEnumInfo(reflection).chooser.map(entry => entry.name),
        ["Never", "LowMediumAndHigh", "MediumAndHigh", "High"]);
    assert.equal(services.enums.GetNameFromValue(reflection, 0), "High");
    assert.equal(services.enums.GetEnumInfo(reflection).exposedName, "ReflectionModeType");
    assert.equal(services.enums.GetNameFromValue("trinity.Tr2Lod", -1), "TR2_LOD_UNSPECIFIED");
    assert.equal(services.enums.GetEnumInfo("trinity.Tr2Lod").chooser, undefined);
    assert.equal(services.enums.GetEnumInfo("trinity.Tr2Lod").exposedName, undefined);
});


test("Trinity shares SOF's registered reflection and LOD objects", async () =>
{
    const { ClassInfo: DistClassInfo } = await import("../../npm/dist/blue/exposure/ClassInfo.js");
    const schema = classRows(DistClassInfo);
    const { blue: services } = await import("../../npm/dist/blue/index.js");
    const cases = [
        ["child/EveChildCloud2", "reflectionMode", "ReflectionMode"],
        ["child/EveChildMesh", "reflectionMode", "ReflectionMode"],
        ["child/EveChildMesh", "lowestLodVisible", "Tr2Lod"],
        ["child/EveChildParticleSystem", "reflectionMode", "ReflectionMode"],
        ["renderable/stretch/EveStretch", "lodLevel", "Tr2Lod"],
        ["spaceObject/EveEffectRoot2", "lodLevel", "Tr2Lod"],
        ["spaceObject/EveSpaceObject2", "reflectionMode", "ReflectionMode"],
        ["spaceObject/EveSpaceObject2", "lodLevel", "Tr2Lod"],
        ["spaceObject/EveTransform", "lodLevel", "Tr2Lod"]
    ];
    for (const [path, member, staticName] of cases)
    {
        const name = path.split("/").at(-1);
        const { [name]: Constructor } = await import(`../../npm/dist/trinity/eve/${path}.js`);
        const field = schema.fieldRow(Constructor, member);
        const identity = staticName === "Tr2Lod" ? "trinity.Tr2Lod" : "trinity.EntityComponents.ReflectionMode";
        assert.equal(enumIdentityOf(field), identity);
        assert.equal(enumMembersOf(field, services.enums), Constructor[staticName]);
        assert.equal(enumMembersOf(field, services.enums), services.enums.GetEnum(identity));
        if (staticName === "ReflectionMode")
        {
            if (field.chooserTable !== null) assert.deepEqual(chooserNamesOf(field), services.enums.GetEnumInfo(identity).chooser.map(entry => entry.name));
            assert.equal(services.enums.GetNameFromValue(identity, 3), "Never");
        }
        else
        {
            assert.equal(enumMembersOf(field, services.enums).TR2_LOD_UNSPECIFIED, -1);
            assert.equal(field.chooserTable, null);
        }
    }
});


test("particle enum consumers share the native owner and chooser", async () =>
{
    const { ClassInfo: DistClassInfo } = await import("../../npm/dist/blue/exposure/ClassInfo.js");
    const schema = classRows(DistClassInfo);
    const { blue: services } = await import("../../npm/dist/blue/index.js");
    const { Tr2ParticleElementDeclarationName: Name } = await import("../../npm/dist/trinity/particle/element/Tr2ParticleElementDeclarationName.js");
    const identity = "trinity.Tr2ParticleElementDeclarationName.Type";
    assert.equal(services.enums.GetEnum(identity), Name.Type);
    assert.deepEqual(Name.Type, { LIFETIME: 0, POSITION: 1, VELOCITY: 2, MASS: 3, CUSTOM: 4 });
    const info = services.enums.GetEnumInfo(identity);
    assert.equal(info.exposedName, "PARTICLE_ELEMENT_TYPE");
    assert.deepEqual(info.chooser.map(entry => entry.name), Object.keys(Name.Type));
    assert.equal(info.chooser[0].description, "Particle life time (2D float)");
    const cases = [
        ["element/Tr2ParticleElementDeclarationName", "type"],
        ["element/Tr2ParticleElementDeclaration", "elementType"],
        ["constraint/Tr2ElementBlendConstraint", "elementType"],
        ["attribute/Tr2ConsecutiveIntegerAttributeGenerator", "elementType"],
        ["attribute/Tr2RandomDirectionAttributeGenerator", "elementType"],
        ["attribute/Tr2RandomIntegerAttributeGenerator", "elementType"],
        ["attribute/Tr2RandomUniformAttributeGenerator", "elementType"]
    ];
    for (const [path, member] of cases)
    {
        const name = path.split("/").at(-1);
        const { [name]: Constructor } = await import(`../../npm/dist/trinity/particle/${path}.js`);
        const field = schema.fieldRow(Constructor, member);
        assert.equal(enumIdentityOf(field), identity);
        assert.equal(enumMembersOf(field, services.enums), Name.Type);
        assert.equal(Constructor.Type, Name.Type);
        if (field.chooserTable !== null) assert.deepEqual(chooserNamesOf(field), info.chooser.map(entry => entry.name));
    }
    const { Tr2ParticleElementData: Data } = await import("../../npm/dist/trinity/particle/element/Tr2ParticleElementData.js");
    const buffers = "trinity.Tr2ParticleElementData.BufferType";
    assert.deepEqual(Data.BufferType, { GPU: 0, CPU: 1, COUNT: 2 });
    assert.equal(enumMembersOf(schema.fieldRow(Data, "bufferType"), services.enums), services.enums.GetEnum(buffers));
    assert.equal(services.enums.GetEnumInfo(buffers).chooser, undefined);
    assert.equal(services.enums.GetEnumInfo(buffers).exposedName, undefined);
});


test("post-process enum fields resolve through Blue with Carbon's choosers", async () =>
{
    const { ClassInfo: DistClassInfo } = await import("../../npm/dist/blue/exposure/ClassInfo.js");
    const schema = classRows(DistClassInfo);
    const { blue: services } = await import("../../npm/dist/blue/index.js");
    // [ module under trinity/postProcess, field, identity, class static, Carbon exposedName ]
    const cases = [
        ["effect/Tr2PPGenericEffect", "quality", "trinity.PostProcess.Quality", "Quality", "PostProcessQuality"],
        ["effect/Tr2PPGenericEffect", "executionSlot", "trinity.Tr2PPGenericEffect.ExecutionSlot", "ExecutionSlot", "Tr2PostProcessExecutionSlot"],
        ["Tr2PostProcessRenderer", "quality", "trinity.PostProcess.Quality", "Quality", "PostProcessQuality"],
        ["Tr2PostProcessRenderer", "bloomDebugMode", "trinity.Tr2PostProcessRenderer.BloomDebugMode", "BloomDebugMode", undefined],
        ["effect/Tr2PPDepthOfFieldEffect", "bokehShape", "trinity.Tr2Bokeh.Shape", "Shape", "BokehShapeType"],
        ["Tr2PostProcessAttributes", "depthOfFieldShape", "trinity.Tr2Bokeh.Shape", "Shape", "BokehShapeType"],
        ["Tr2PostProcessAttributes", "priority", "trinity.PostProcessEnums.Priority", "Priority", "Tr2PostProcessPriority"],
        ["effect/Tr2PPTaaEffect", "quality", "trinity.Tr2PPTaaEffect.Quality", "Quality", "TaaQuality"],
        ["effect/Tr2PPTaaEffect", "debug", "trinity.Tr2PPTaaEffect.Debug", "Debug", "TaaDebug"],
        ["Tr2SSAO", "quality", "trinity.SSAOQuality", "SSAOQuality", "SSAOQuality"],
        ["BlurContext", "type", "trinity.PostProcessBlur.BlurType", "BlurType", undefined],
        ["BlurContext", "channel", "trinity.PostProcessBlur.BlurChannel", "BlurChannel", undefined],
        ["BlurContext", "process", "trinity.PostProcessBlur.BlurProcess", "BlurProcess", undefined],
        ["BlurContext", "finalize", "trinity.PostProcessBlur.BlurFinalize", "BlurFinalize", undefined]
    ];
    for (const [path, member, identity, staticName, exposedName] of cases)
    {
        const name = path.split("/").at(-1);
        const { [name]: Constructor } = await import(`../../npm/dist/trinity/postProcess/${path}.js`);
        const field = schema.fieldRow(Constructor, member);
        assert.equal(enumIdentityOf(field), identity, `${name}.${member}`);
        assert.equal(enumMembersOf(field, services.enums), Constructor[staticName], `${name}.${member}`);
        assert.equal(enumMembersOf(field, services.enums), services.enums.GetEnum(identity));
        assert.equal(services.enums.GetEnumInfo(identity).exposedName, exposedName);
    }

    // Choosers keep Carbon's order and omit the sentinels.
    const labels = identity => services.enums.GetEnumInfo(identity).chooser.map(entry => entry.name);
    assert.deepEqual(labels("trinity.PostProcess.Quality"), [ "Low", "Medium", "High" ]);
    assert.deepEqual(labels("trinity.PostProcessEnums.Priority"), [ "UI", "High", "Medium", "Low", "SceneDefault" ]);
    assert.deepEqual(labels("trinity.SSAOQuality"), [ "Lowest", "Low", "Medium", "High", "Highest" ]);
    assert.equal(services.enums.GetNameFromValue("trinity.Tr2PPTaaEffect.Debug", 1), "Motion Vectors");
});


test("curve enum fields resolve through Blue, and audio shares Blue's TRIEXTRAPOLATION", async () =>
{
    const { ClassInfo: DistClassInfo } = await import("../../npm/dist/blue/exposure/ClassInfo.js");
    const schema = classRows(DistClassInfo);
    const { blue: services } = await import("../../npm/dist/blue/index.js");
    // [ module, field, identity, class static ]
    const cases = [
        ["trinity/curves/curve/Tr2CurveScalar", "extrapolationBefore", "trinity.Tr2CurveExtrapolation"],
        ["trinity/curves/curve/Tr2CurveQuaternion", "extrapolationAfter", "trinity.Tr2CurveExtrapolation"],
        ["trinity/curves/curve/Tr2CurveVector3Lerp", null, "trinity.Tr2CurveVector3LerpKeyInterpolation"],
        ["trinity/curves/key/Tr2CameraFollowCurveKey", null, "trinity.Tr2FollowCurveKeyInterpolation"],
        ["trinity/curves/key/Tr2ObjectFollowCurveKey", null, "trinity.Tr2ObjectFollowCurveKey.RotationSetting"],
        ["trinity/curves/key/Tr2ScalarExprKey", null, "trinity.ScalarInterpolationChooser"],
        ["trinity/curves/curve/TriColorSequencer", "operator", "blue.TRIOPERATOR"],
        ["trinity/curves/curve/TriVectorSequencer", "operator", "blue.TRIOPERATOR"],
        ["trinity/curves/curve/TriEventCurve", "extrapolation", "blue.TRIEXTRAPOLATION"],
        ["audio/trinity/audio/AudEventCurve", "extrapolation", "blue.TRIEXTRAPOLATION"]
    ];
    for (const [path, member, identity] of cases)
    {
        const name = path.split("/").at(-1);
        const { [name]: Constructor } = await import(`../../npm/dist/${path}.js`);
        const fields = schema.rowsOf(Constructor).filter(field => enumIdentityOf(field) === identity);
        assert.ok(fields.length, `${name} has a field typed ${identity}`);
        if (member) assert.ok(fields.some(field => field.name === member), `${name}.${member}`);
        for (const field of fields) assert.equal(enumMembersOf(field, services.enums), services.enums.GetEnum(identity));
    }
    assert.deepEqual(services.enums.GetEnumInfo("trinity.Tr2ObjectFollowCurveKey.RotationSetting").chooser.map(entry => entry.name),
        [ "NO_ROTATION", "LOCATOR_ROTATION", "MODEL_ROTATION" ]);
    assert.equal(services.enums.GetEnumInfo("blue.TRIOPERATOR").exposedName, undefined);
});


test("definition-site Create names the enum in the registry and adds no property", () =>
{
    const registry = new CjsBlueEnumRegistry();
    const values = { ZERO: 0, FIRST: 1, ALIAS: 1, SECOND: 2 };
    assert.equal(registry.Create("test.Created", values), values);
    // The name lives in the registry: nothing adds a property after construction.
    assert.equal(registry.GetEnumName(values), "test.Created");
    assert.deepEqual(Reflect.ownKeys(values), Object.keys(values));
    assert.equal(JSON.stringify(values), '{"ZERO":0,"FIRST":1,"ALIAS":1,"SECOND":2}');
    assert.deepEqual(Object.keys(values), ["ZERO", "FIRST", "ALIAS", "SECOND"]);
    assert.ok(Object.isFrozen(values));
    assert.equal(registry.Get("test.Created"), values);
    assert.equal(registry.Create("test.Created", values), values);
    assert.equal(registry.Register("test.Created", values), values);
    assert.equal(registry.Set("test.Created", values), values);
    assert.equal(registry.GetValueName("test.Created", 1), "FIRST | ALIAS");
    assert.equal(registry.GetValueNameAsBitMask("test.Created", 3), "FIRST | ALIAS | SECOND");
    assert.equal(getEnumName(values), null, "getEnumName reads the one global registry");
    assert.equal(blue.enums.HasEnum("test.Created"), false, "local registry must not publish globally");
});

test("Create and Set reject conflicting registrations without freezing or naming rejected values", () =>
{
    const registry = new CjsBlueEnumRegistry();
    const original = registry.Create("test.Atomic", { A: 1 });
    for (const method of ["Create", "Register", "Set"])
    {
        const rejected = { A: 1 };
        assert.throws(() => registry[method]("test.Atomic", rejected), /conflicts/);
        assert.equal(Object.isFrozen(rejected), false);
        assert.deepEqual(Reflect.ownKeys(rejected), [ "A" ]);
        assert.equal(registry.Get("test.Atomic"), original);
    }
    const invalid = { A: 1 };
    assert.throws(() => registry.Create("test.Bad", invalid, {chooser: [{name: "B", value: 2}]}), TypeError);
    assert.deepEqual(Reflect.ownKeys(invalid), [ "A" ]);
    assert.equal(Object.isFrozen(invalid), false);
    assert.equal(registry.HasEnum("test.Bad"), false);
    // One object, one name, within a registry; there is one registry in production.
    assert.throws(() => registry.Create("test.Wrong", original), /canonical name/);
    // Create no longer writes to the literal, so an already-frozen one is accepted.
    const frozen = Object.freeze({ A: 1 });
    assert.equal(registry.Create("test.Frozen", frozen), frozen);
});
