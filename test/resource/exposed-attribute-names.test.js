import assert from "node:assert/strict";
import test from "node:test";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../npm/dist/blue/schema/types/index.js";
import { EDITFLAGS } from "../../npm/dist/global/consts/blue.js";
import { classRows } from "../support/classRows.js";
import { CjsGraph } from "../../npm/dist/global/graph/CjsGraph.js";
import { blackBuilder, readBlack } from "../support/blackReader.js";
import { CjsBlackFormat } from "../../npm/dist/blue/formats/black/index.js";
import { YamlReader } from "../../npm/dist/blue/formats/yaml/YamlReader.js";
import { EveVirtualCameraBehaviourVector3Damping } from "../../npm/dist/trinity/index.js";
import { TriStepToggleCubemap } from "../../npm/dist/trinity/renderJob/index.js";
const { memberRows } = classRows(ClassInfo, carbonTypeOfEntry);

// Carbon exposes these two members under their C++ names, prefix included:
// MAP_ATTRIBUTE( "m_dampingRatio", m_dampingRatio, ..., Be::READWRITE | Be::PERSIST )
// (EveVirtualCameraBehaviour_Blue.cpp:206) and MAP_ATTRIBUTE( "m_showCubemap",
// m_showCubemap, ..., Be::READWRITE ) (TriStepToggleCubemap_Blue.cpp:17-21).
// The JS keys drop the prefix, so every reader and writer must resolve the
// exposed name through `be.mapAttribute`, never the JS key.
const DAMPING = "EveVirtualCameraBehaviourVector3Damping";
const TOGGLE = "TriStepToggleCubemap";
function readRed(text) {
    const reader = new YamlReader();
    reader._isStrict = true;
    return reader.CreateObjectFromString(text);
}

test("the schema declares Carbon's exposed name apart from the JS key", () =>
{
    const damping = memberRows(EveVirtualCameraBehaviourVector3Damping).find(member => member.key === "dampingRatio");
    assert.equal(damping.name, "m_dampingRatio");
    assert.equal(damping.origin, ClassInfo.Origin.BLUE);
    assert.equal(((damping.flags & EDITFLAGS.PERSIST) !== 0), true);
    const toggle = memberRows(TriStepToggleCubemap).find(member => member.key === "showCubemap");
    assert.equal(toggle.name, "m_showCubemap");
    assert.equal(((toggle.flags & EDITFLAGS.PERSIST) !== 0), false, "Carbon exposes m_showCubemap READWRITE, not PERSIST");
    assert.equal(Object.hasOwn(new EveVirtualCameraBehaviourVector3Damping(), "m_dampingRatio"), false);
    assert.equal(Object.hasOwn(new TriStepToggleCubemap(), "m_showCubemap"), false);
});

test("Black reads m_dampingRatio into dampingRatio and keeps the exposed name in its payload", () =>
{
    const black = new BlackFixture();
    const bytes = black.Finish(black.Object(1, DAMPING, [ [ "m_dampingRatio", f32(0.25) ] ]));
    const instance = readBlack(bytes);
    assert.ok(instance instanceof EveVirtualCameraBehaviourVector3Damping);
    assert.equal(instance.dampingRatio, 0.25);
    assert.equal(Object.hasOwn(instance, "m_dampingRatio"), false);
    const payload = CjsBlackFormat.readPayload(bytes).object;
    assert.equal(payload.m_dampingRatio, 0.25);
    assert.deepEqual(payload, CjsGraph.get(instance, { full: true, refs: true, forceTypeTags: true, persistOnly: true }), "payload preserves the existing full-data contract");
    const defaults = new BlackFixture();
    const empty = defaults.Finish(defaults.Object(1, DAMPING, []));
    const defaultPayload = CjsBlackFormat.readPayload(empty).object;
    assert.equal(defaultPayload._type, DAMPING);
    assert.equal(Object.hasOwn(defaultPayload, "m_dampingRatio"), true);
    assert.equal(defaultPayload.m_dampingRatio, new EveVirtualCameraBehaviourVector3Damping().dampingRatio);
    assert.equal(Object.hasOwn(payload, "dampingRatio"), false);

    // The JS key is not a Black field name.
    const byKey = new BlackFixture();
    const keyed = byKey.Finish(byKey.Object(1, DAMPING, [ [ "dampingRatio", f32(0.25) ] ]));
    assert.throws(() => readBlack(keyed), /Invalid attribute: dampingRatio/);
});

test("YamlReader reads the exposed name and the values service exports it", () =>
{
    const red = `type: ${DAMPING}\nm_dampingRatio: 0.25\n`;
    const instance = readRed(red);
    assert.ok(instance instanceof EveVirtualCameraBehaviourVector3Damping);
    assert.equal(instance.dampingRatio, 0.25);
    assert.equal(Object.hasOwn(instance, "m_dampingRatio"), false);
    const payload = CjsGraph.get(instance, { full: true, persistOnly: false, typeTags: true });
    assert.equal(payload.m_dampingRatio, 0.25);
    assert.equal(Object.hasOwn(payload, "dampingRatio"), false);

    // The JS key is not a Red attribute name.
    assert.throws(() => readRed(`type: ${DAMPING}\ndampingRatio: 0.25\n`), /dampingRatio/);
});

test("Black and strict YamlReader refuse nonpersisted m_showCubemap under either spelling", () =>
{
    // IRootReaderBase::FindEntry (IRootReader.cpp:303-318) matches PERSIST entries only.
    for (const name of [ "m_showCubemap", "showCubemap" ])
    {
        const black = new BlackFixture();
        const bytes = black.Finish(black.Object(1, TOGGLE, [ [ name, new Uint8Array([ 0 ]) ] ]));
        assert.throws(() => readBlack(bytes), new RegExp(`Invalid attribute: ${name}`));
    }
    for (const name of [ "m_showCubemap", "showCubemap" ])
    {
        assert.throws(() => readRed(`type: ${TOGGLE}\n${name}: 0\n`), new RegExp(name));
    }
});

test("the graph writer emits m_dampingRatio, not the JS key, and reads it back into dampingRatio", () =>
{
    const source = new EveVirtualCameraBehaviourVector3Damping();
    source.dampingRatio = 0.5;
    const values = CjsGraph.get(source, { forceTypeTags: true }), text = JSON.stringify(values);
    assert.match(text, /"m_dampingRatio"/u);
    assert.doesNotMatch(text, /"dampingRatio"/u);
    const read = CjsGraph.from(null, values);
    assert.ok(read instanceof EveVirtualCameraBehaviourVector3Damping);
    assert.equal(read.dampingRatio, 0.5);

    // READWRITE without PERSIST is not written (Carbon's PERSIST gate).
    const toggle = new TriStepToggleCubemap();
    toggle.showCubemap = false;
    const toggleText = JSON.stringify(CjsGraph.get(toggle));
    assert.doesNotMatch(toggleText, /showCubemap/u);
});

class BlackFixture
{
    strings = [];
    String(value)
    {
        let index = this.strings.indexOf(value);
        if (index === -1) { index = this.strings.length; this.strings.push(value); }
        return u16(index);
    }
    Object(id, kind = null, fields = [])
    {
        if (kind === null) return u32(id);
        const parts = [ this.String(kind) ];
        for (const [ name, value ] of fields) parts.push(concat([ this.String(name), value ]));
        const body = concat(parts);
        return concat([ u32(id), u32(body.length), body ]);
    }
    Finish(root)
    {
        const narrowParts = [ u16(this.strings.length) ];
        for (const value of this.strings) narrowParts.push(concat([ new TextEncoder().encode(value), new Uint8Array(1) ]));
        const strings = concat(narrowParts), wideStrings = u16(0);
        return concat([ u32(0xb1acf11e), u32(1), u32(strings.length), strings, u32(wideStrings.length), wideStrings, root ]);
    }
}

function concat(parts)
{
    const bytes = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
    let offset = 0;
    for (const part of parts) { bytes.set(part, offset); offset += part.length; }
    return bytes;
}

function u16(value)
{
    const bytes = new Uint8Array(2);
    new DataView(bytes.buffer).setUint16(0, value, true);
    return bytes;
}

function u32(value)
{
    const bytes = new Uint8Array(4);
    new DataView(bytes.buffer).setUint32(0, value, true);
    return bytes;
}

function f32(value)
{
    const bytes = new Uint8Array(4);
    new DataView(bytes.buffer).setFloat32(0, value, true);
    return bytes;
}
