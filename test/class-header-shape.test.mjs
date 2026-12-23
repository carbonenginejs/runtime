import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { requireCarbonRoot } from "../scripts/lib/carbon-root.js";
import { attributeKeys, constructorBodyAssignments, headerTypes, jsClasses, structDefaults, compareDefaults, compareInitializers, convertedInitializer, literalValue, memberDeclarations } from "../scripts/lib/carbon-header-shape.js";

test("header coverage distinguishes definitions, nested types, forwards and specializations", () =>
{
    const source = `// struct Fiction {};
class Forward;
struct First
{
struct Nested {};
};
template<class T>
class Generic {};
struct hash<First> {};
struct std::hash<First> {};
BLUE_INTERFACE( IContract ) : public IRoot
{
};
BLUE_CLASS( Last ) : public IContract {};
namespace Backend {
class Implementation {};
}
`;
    assert.deepEqual(headerTypes(source).map(type => type.qualifiedName), [ "First", "Generic", "IContract", "Last", "Backend::Implementation" ]);
});

test("header coverage reads the Blue import and export macros", () =>
{
    const source = `BLUE_CLASS_IMPL( Declared );
BLUE_INTERFACE_EXPORT( IExported ) : public IRoot
{
};
BLUE_BLUEIMPORT_CLASS( Imported ) :
    public IRoot
{
};
`;
    assert.deepEqual(headerTypes(source).map(type => [ type.name, type.kind ]), [ [ "IExported", "interface" ], [ "Imported", "class" ] ]);
});

test("JS class promises cannot be satisfied by comments, strings, or nested classes", () =>
{
    const source = `// class Promised {}
const text = "class Promised {}";
export function Make() { class Nested {} return Nested; }
class Private {}
export class Named {}
export default class Default {}
`;
    assert.deepEqual(jsClasses(source).map(node => node.id.name), [ "Private", "Named", "Default" ]);
});

test("zero-argument constructor defaults do not merge parameterized overloads", () =>
{
    const [ type ] = headerTypes(`struct Sample {
Sample() : enabled(false), value(1), unknown(factory(1, 2)) { value = 3; }
Sample(int v) : enabled(true), value(v) {}
bool enabled;
int value;
Thing unknown;
};`);
    const { defaults, unchecked } = structDefaults(type);
    assert.equal(defaults.get("value"), "1");
    assert.equal(defaults.get("unknown"), "factory(1, 2)");
    assert.ok(unchecked.includes("constructor body requires review"));
    const result = compareDefaults(type, jsClasses("class Sample { enabled = false; value = 0; unknown = null; }")[0]);
    assert.deepEqual(result.mismatches, [ "value: Carbon 1, JS 0" ]);
    assert.ok(result.unchecked.some(value => value.includes("factory(1, 2)")));
});

test("unsupported constructor expressions are unchecked, never equal", () =>
{
    const [ type ] = headerTypes("struct Sample { Sample(int v = 1); int value; };");
    const result = compareDefaults(type, jsClasses("class Sample { value = 1; }")[0]);
    assert.equal(result.checked.length, 0);
    assert.equal(result.unchecked.length, 1);
    assert.equal(literalValue("0xffU").value, 255);
    assert.equal(literalValue("0x1f").value, 31);
    assert.equal(literalValue("010").value, 8);
    assert.equal(literalValue("-010").value, -8);
    assert.equal(literalValue("factory()").known, false);
});

test("constructor overrides and static fields cannot silently prove instance defaults", () =>
{
    const [ withDestructor ] = headerTypes("struct S { int x=1; ~ S() {} S():x(2){} };");
    assert.deepEqual(compareDefaults(withDestructor, jsClasses("class S { x=1; }")[0]).mismatches, [ "x: Carbon 2, JS 1" ]);
    const [ type ] = headerTypes("struct S { int x=1; S(){x=2;} };");
    const staticResult = compareDefaults(type, jsClasses("class S { static x=1; }")[0]);
    assert.equal(staticResult.checked.length, 0);
    assert.ok(staticResult.unchecked.includes("constructor body requires review"));
    const instanceResult = compareDefaults(type, jsClasses("class S { x=1; constructor(){this.x=2;} }")[0]);
    assert.ok(instanceResult.unchecked.includes("JS constructor body requires review"));
});

const donor = path.join(requireCarbonRoot(), "trinity/trinityal/Tr2HalHelperStructures.h");
test("real Carbon sampler: filter, address and comparison zero mutations each fail", () =>
{
    const type = headerTypes(readFileSync(donor, "utf8")).find(value => value.name === "Tr2SamplerDescription");
    const source = readFileSync(new URL("../src/trinityal/Tr2HalHelperStructures/Tr2SamplerDescription.js", import.meta.url), "utf8");
    const cppConstants = { "Tr2RenderContextEnum::TF_POINT": 1, "Tr2RenderContextEnum::TA_WRAP": 1, "Tr2RenderContextEnum::CMP_ALWAYS": 8 };
    const jsConstants = { "TextureFilter.TF_POINT": 1, "TextureAddressMode.TA_WRAP": 1, "CompareFunc.CMP_ALWAYS": 8 };
    const original = compareDefaults(type, jsClasses(source)[0], cppConstants, jsConstants);
    assert.deepEqual(original.mismatches, []);
    for (const member of [ "m_minFilter", "m_magFilter", "m_mipFilter", "m_addressU", "m_addressV", "m_addressW", "m_comparisonFunc" ])
    {
        // The JS field is Carbon's member without its m_ prefix; mismatches report the native name.
        const field = member.replace(/^m_/, "");
        const mutated = source.replace(new RegExp(`\\b${field} = [^;]+;`), `${field} = 0;`);
        const result = compareDefaults(type, jsClasses(mutated)[0], cppConstants, jsConstants);
        assert.equal(result.mismatches.length, 1, member);
        assert.ok(result.mismatches[0].startsWith(member + ":"));
    }
    assert.ok(original.unchecked.includes("constructor body requires review"));
});

test("member declarations carry Carbon access, nested owner and inline body", () =>
{
    // The continued string (EveCamera.h:6-11) must not unbalance the masking.
    const source = `#define DESCRIPTION \\
    "line one \r\n\\
line two."
class Owner : public IRoot
{
public:
    struct Entry : public ICallback
    {
        void Submit( int context ) override;
    };
    void Run() { Helper(); }
    const char* Name() const { return "owner"; }
protected:
    bool Helper( int a = Other( 1 ) );
private:
    virtual void Pure() = 0;
};
`;
    const owner = headerTypes(source).find(type => type.name === "Owner");
    assert.ok(owner);
    assert.deepEqual(memberDeclarations(owner, "Submit"), [ { access: "public", nested: "Entry", inline: false, pure: false } ]);
    assert.deepEqual(memberDeclarations(owner, "Run"), [ { access: "public", nested: null, inline: true, pure: false } ]);
    assert.deepEqual(memberDeclarations(owner, "Helper"), [ { access: "protected", nested: null, inline: false, pure: false } ]);
    assert.deepEqual(memberDeclarations(owner, "Other"), []);
    assert.deepEqual(memberDeclarations(owner, "Pure"), [ { access: "private", nested: null, inline: false, pure: true } ]);
});

test("a class's constructor initialisers compare as the member stores them", () =>
{
    // EveHazeSet.cpp:67 initialises a float with false; TriStepFilterVisibilityResults.cpp:8 a uint32_t with -1.
    assert.equal(convertedInitializer("false", "float", {}), "0");
    assert.equal(convertedInitializer("true", "bool", {}), "true");
    assert.equal(convertedInitializer("-1", "uint32_t", {}), "4294967295");
    assert.equal(convertedInitializer("-1", "int", {}), "-1");
    assert.equal(convertedInitializer("-1", undefined, {}), "-1");
    assert.equal(convertedInitializer("factory()", "uint32_t", {}), "factory()");

    const defaults = new Map([ [ "m_gain", convertedInitializer("false", "float", {}) ], [ "m_filter", convertedInitializer("-1", "uint32_t", {}) ], [ "m_count", "3" ] ]);
    const result = compareInitializers(defaults, [], jsClasses("class Sample { gain = 0; filter = 4294967295; _count = 2; }")[0]);
    assert.deepEqual(result.mismatches, [ "m_count: Carbon 3, JS 2" ]);
    assert.deepEqual(result.checked, [ "m_gain", "m_filter", "m_count" ]);
});

test("a constructor body's top-level assignments override its initialisers", () =>
{
    // Tr2SolidSet.cpp:12-18: the init list gives 0, the body 100.
    const source = [
        "Tr2SolidSet::Tr2SolidSet( IRoot* lockobj ) :",
        "\tm_maxCurrentTriangleCount( 0 )",
        "{",
        "\tm_maxCurrentTriangleCount = 100; // the budget",
        "\tfor( int i = 0; i < 2; ++i ) { m_inner = 3; }",
        "\tm_capacity = m_maxCurrentTriangleCount / 2;",
        "\tif( m_a == m_b ) {}",
        "}"
    ].join("\n");
    assert.deepEqual([ ...constructorBodyAssignments(source, 2) ], [ [ "m_maxCurrentTriangleCount", "100" ], [ "m_capacity", "m_maxCurrentTriangleCount / 2" ] ]);
});

test("an attribute row exposing a member under another name gives its JS key", () =>
{
    // Tr2Sprite2dContainer_Blue.cpp:76-77: "cacheContents" is m_cacheContentsHint; m_cacheContents is another member.
    const keys = attributeKeys([
        { kind: "ATTR", name: "cacheContents", member: "m_cacheContentsHint" },
        { kind: "ATTR", name: "speed", member: "m_speed" },
        { kind: "ATTR", name: "firstId", member: "m_ids[0]" }
    ]);
    assert.deepEqual([ ...keys ], [ [ "m_cacheContentsHint", "cacheContents" ], [ "m_cacheContents", null ], [ "cacheContents", null ] ]);
    const defaults = new Map([ [ "m_cacheContentsHint", "false" ], [ "m_cacheContents", "true" ] ]);
    const result = compareInitializers(defaults, [], jsClasses("class Container { cacheContents = false; }")[0], {}, {}, keys);
    assert.deepEqual(result.checked, [ "m_cacheContentsHint" ]);
    assert.deepEqual(result.mismatches, []);
});

test("a float field written Math.fround(literal) compares its literal", () =>
{
    // SpatialAudioSettings.cpp:51 initialises m_transmissionLoss with 1.0f.
    const defaults = new Map([ [ "m_transmissionLoss", "1.0f" ], [ "m_gain", "0.7f" ] ]);
    const result = compareInitializers(defaults, [], jsClasses("class Settings { _transmissionLoss = Math.fround(0.7); gain = Math.fround(0.7); }")[0]);
    assert.deepEqual(result.checked, [ "m_transmissionLoss", "m_gain" ]);
    assert.deepEqual(result.mismatches, [ "m_transmissionLoss: Carbon 1, JS 0.7" ]);
});
