import assert from "node:assert/strict";
import { test } from "node:test";
import { annotationStatuses, readCarbonAnnotations, readUiClasses } from "../../scripts/lint-ui-annotations.js";

let line = 10;
const described = (name, description) => ({ name, description, source: "eve/Fixture_Blue.cpp", line: line++ });

/** A carbon-blue report in the scanner's shape: Fixture's annotated descriptions, and a class we lack. */
function fixtureReport()
{
    line = 10;
    return {
        classes: [
            {
                name: "Fixture",
                blue: {
                    exposures: [ described("Fixture", "A fixture.\n:jessica-icon: fa-map-pin") ],
                    attributes: [
                        described("fogStart", "Depth at which fogging starts.\n:jessica-group: Fog"),
                        described("fogEnd", ":jessica-group: Fog"),
                        described("fogMax", "Maximum.\n:jessica-numeric-range: (0, 1)"),
                        described("plain", "No annotation here."),
                        described("inherited", ":jessica-widget: boneindex"),
                        described("color0", ":jessica-group: Glow Colors"),
                        described("color1", ":jessica-group: FX Colors"),
                        described("speed", ":jessica-group: Motion"),
                        described("gone", ":jessica-hidden: True"),
                        described("odd", ":jessica-unknown: x"),
                        described("linkOnly", "Help.\n:jessica-help-url: https://example.invalid/page")
                    ],
                    properties: [],
                    methods: [ described("Play", "Play it:jessica-icon: play.png") ]
                }
            },
            {
                name: "Absent",
                blue: { exposures: [ described("Absent", "") ], attributes: [ described("level", ":jessica-group: Mix") ], properties: [], methods: [] }
            }
        ]
    };
}

const source = `
@be.define({
  name: "Fixture",
  members: [
    [ be.ATTR, "fogStart", be.READWRITE ],
    [ be.ATTR, "fogEnd", be.READWRITE ],
    [ be.ATTR, "fogMax", be.READWRITE ],
    [ be.ATTR, "inherited", be.READWRITE ],
    [ be.ATTR_INDEX, "color0", be.READWRITE, 0, "colors" ],
    [ be.ATTR_INDEX, "color1", be.READWRITE, 1, "colors" ],
    [ be.ATTR, "speed", be.READ ],
    [ be.PROP, "speedAlias", "speed" ],
    [ be.ATTR, "odd", be.READ ],
    [ be.METHOD, "Play", be.WRAP ]
  ]
})
export class Fixture extends Base
{
  @type.float32
  @meta.ui({
    group: "Fog",
    label: "Start"
  })
  fogStart = 0;

  @meta.ui({
    group: "Haze"
  })
  fogEnd = 0;

  fogMax = 0;

  colors = [];

  speed = 0;

  odd = 0;

  Play() {}
}
`;

function statuses()
{
    const classes = new Map(readUiClasses(source, "src/Fixture.js").map(entry => [ entry.name, entry ]));
    return Object.fromEntries(annotationStatuses(readCarbonAnnotations([ fixtureReport() ]), classes).map(status => [ status.id, status ]));
}

test("a bag holding Carbon's facts is placed, and may hold more of ours", () =>
{
    const status = statuses()["Fixture.fogStart"];
    assert.equal(status.status, "placed");
    assert.deepEqual(status.facts, { group: "Fog" }, "the help text is not a fact");
});

test("a member with no bag is missing, and a bag with another value differs", () =>
{
    const all = statuses();
    assert.equal(all["Fixture.fogMax"].status, "missing");
    assert.deepEqual(all["Fixture.fogMax"].facts, { min: 0, max: 1 });
    assert.equal(all["Fixture.fogMax"].key, "fogMax");
    assert.equal(all["Fixture.fogEnd"].status, "differs");
});

test("a row with no member of its own waits for a row bag", () =>
{
    const all = statuses();
    assert.equal(all["Fixture.inherited"].status, "waiting-row", "the member is declared elsewhere");
    assert.equal(all["Fixture.color0"].status, "waiting-row", "element rows of one member carry different facts");
    assert.equal(all["Fixture.color1"].status, "waiting-row");
    assert.equal(all["Fixture.speed"].status, "waiting-row", "another row lands on the member and carries none");
});

test("class and method annotations wait for their bags; a method's annotation may follow its text", () =>
{
    const all = statuses();
    assert.equal(all["Fixture (class)"].status, "waiting-class");
    assert.deepEqual(all["Fixture (class)"].facts, { icon: "fa-map-pin" });
    assert.equal(all["Fixture.Play()"].status, "waiting-method");
    assert.deepEqual(all["Fixture.Play()"].facts, { icon: "play.png" });
});

test("no row, no class, and a description the converter refuses are each reported", () =>
{
    const all = statuses();
    assert.equal(all["Fixture.gone"].status, "no-row");
    assert.equal(all["Absent.level"].status, "unplaced");
    assert.equal(all["Fixture.odd"].status, "unreadable");
    assert.match(all["Fixture.odd"].error, /has no UI field/);
    assert.equal(all["Fixture.plain"], undefined, "a description without annotations is not read");
    assert.equal(all["Fixture.linkOnly"], undefined, "the converter leaves help links out, so a link alone places nothing");
});

test("a row bag in the define's ui places a row with no member of its own", () =>
{
    const written = source.replace("    [ be.METHOD, \"Play\", be.WRAP ]\n  ]", `    [ be.METHOD, "Play", be.WRAP ]
  ],
  ui: {
    inherited: {
      widget: "boneindex"
    },
    color0: {
      group: "Glow Colors"
    },
    color1: {
      group: "Other"
    }
  }`);
    const classes = new Map(readUiClasses(written, "src/Fixture.js").map(entry => [ entry.name, entry ]));
    const all = Object.fromEntries(annotationStatuses(readCarbonAnnotations([ fixtureReport() ]), classes).map(status => [ status.id, status ]));
    assert.equal(all["Fixture.inherited"].status, "placed");
    assert.equal(all["Fixture.color0"].status, "placed");
    assert.equal(all["Fixture.color1"].status, "differs");
    assert.equal(all["Fixture.speed"].status, "waiting-row", "rows without a row bag still wait");
});

test("method rows on one method with different facts wait for row bags", () =>
{
    const written = source.replace("    [ be.METHOD, \"Play\", be.WRAP ]", "    [ be.METHOD, \"Play\", be.WRAP ],\n    [ be.METHOD, \"Start\", be.WRAP, \"Play\" ]");
    const classes = new Map(readUiClasses(written, "src/Fixture.js").map(entry => [ entry.name, entry ]));
    const all = Object.fromEntries(annotationStatuses(readCarbonAnnotations([ fixtureReport() ]), classes).map(status => [ status.id, status ]));
    assert.equal(all["Fixture.Play()"].status, "waiting-row", "Start lands on Play and carries no facts");
});

test("a resource, which takes no decorators, carries its bags through meta.decorateField", () =>
{
    const resource = `
export class TriFixtureRes extends BlueAsyncRes
{
  width = 0;
  height = 0;
}
meta.decorateField(TriFixtureRes, "width", type.uint32);
meta.decorateField(TriFixtureRes, "height", type.uint32, meta.ui({
  group: "Size"
}));
be.define({
  name: "TriFixtureRes",
  members: [
    [ be.ATTR, "width", be.READ ],
    [ be.ATTR, "height", be.READ ]
  ]
})(TriFixtureRes);
`;
    line = 10;
    const report = { classes: [ { name: "TriFixtureRes", blue: {
        exposures: [ described("TriFixtureRes", "") ],
        attributes: [ described("width", ":jessica-group: Size"), described("height", ":jessica-group: Size") ],
        properties: [], methods: [] } } ] };
    const classes = new Map(readUiClasses(resource, "src/TriFixtureRes.js").map(entry => [ entry.name, entry ]));
    const all = Object.fromEntries(annotationStatuses(readCarbonAnnotations([ report ]), classes).map(status => [ status.id, status ]));
    assert.equal(all["TriFixtureRes.width"].status, "missing");
    assert.equal(all["TriFixtureRes.height"].status, "placed");
});

test("a class bag or a method bag, once written, is compared like a member's", () =>
{
    const written = source
        .replace("export class Fixture", "@meta.ui({\n  icon: \"fa-map-pin\"\n})\nexport class Fixture")
        .replace("  Play() {}", "  @meta.ui({\n    icon: \"other.png\"\n  })\n  Play() {}");
    const classes = new Map(readUiClasses(written, "src/Fixture.js").map(entry => [ entry.name, entry ]));
    const all = Object.fromEntries(annotationStatuses(readCarbonAnnotations([ fixtureReport() ]), classes).map(status => [ status.id, status ]));
    assert.equal(all["Fixture (class)"].status, "placed");
    assert.equal(all["Fixture.Play()"].status, "differs");
});
