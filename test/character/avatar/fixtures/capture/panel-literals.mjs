// Captures the literals and labels today's character panel holds as code, for panel-doors.test.js and
// panel-data-doors.test.js, which compare the catalogue's data with them once that code is gone:
// - Graphene's character host at graphene commit d2e7ebd (`TrinityCharacter.js`): SECTIONS (:105), OUTFIT (:185),
//   SCULPT_RANGE (:197), SCULPT_GROUPS (:204), RANGES (:245), the stage's sun, ambient and clear colour (:1458-1461,
//   1470), the sex field and its labels (:2015), the animation amounts' range (:2040, 2042), the Shape controls' split
//   (:3049-3050) and the Morphs labels (:2987-2991, 3011); its background menu's fit and wrap labels (`SceneLoader.js:226,
//   243`);
// - the old part classes at runtime commit 335c68148 (`src/character/application/CjsPaperDoll*.js`): each class's
//   field labels (`@meta.ui.description` above a member).
// Each is read from git at its commit, so the capture needs no checkout state and no content.
//
// Run from the runtime folder, with Graphene beside it: node test/character/avatar/fixtures/capture/panel-literals.mjs
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { WriteFixture } from "./fixture.mjs";

const GRAPHENE = new URL("../../../../../../graphene/", import.meta.url), RUNTIME = new URL("../../../../../", import.meta.url);
const GRAPHENE_COMMIT = "d2e7ebd", RUNTIME_COMMIT = "335c68148";

/**
 * A file at a commit of a repository.
 * @param {URL} repository The repository's folder.
 * @param {string} commit The commit.
 * @param {string} path The file's path in the repository.
 * @returns {string}
 */
function Show(repository, commit, path)
{
    return execFileSync("git", [ "-C", fileURLToPath(repository), "show", commit + ":" + path ], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
}

/**
 * The text of a `const NAME = [ ... ];` block.
 * @param {string} source The source.
 * @param {string} name The constant's name.
 * @returns {string}
 */
function Block(source, name)
{
    return source.match(new RegExp("const " + name + " = \\[([\\s\\S]*?)\\n\\];", "u"))[1];
}

/**
 * The one match of a pattern in a source, its groups as numbers.
 * @param {string} source The source.
 * @param {RegExp} pattern The pattern.
 * @returns {number[]}
 */
function Numbers(source, pattern)
{
    const match = source.match(pattern);
    if (match === null) throw new Error("No match for " + pattern);
    return match.slice(1).map(Number);
}

const host = Show(GRAPHENE, GRAPHENE_COMMIT, "src/features/character/runtime/TrinityCharacter.js");
const scene = Show(GRAPHENE, GRAPHENE_COMMIT, "src/features/scene/SceneLoader.js");

const sections = Array.from(Block(host, "SECTIONS").matchAll(/\{ key: '(\w+)', title: '([^']+)'([^}]*)\}/gu), match => ({
    name: match[1], title: match[2], neutral: /neutral: true/u.test(match[3]), availableOnly: /availableOnly: true/u.test(match[3]),
    colors: !/colours: false/u.test(match[3])
}));
const outfit = Array.from(Block(host, "OUTFIT").matchAll(/\{ key: '(\w+)', chance: ([\d.]+) \}/gu), match => ({ name: match[1], chance: Number(match[2]) }));
const ranges = Array.from(host.match(/const RANGES = \{([^\n]+)\};/u)[1].matchAll(/(\w+): \{ min: ([\d.]+), max: ([\d.]+), step: ([\d.]+) \}/gu),
    match => ({ name: match[1], min: Number(match[2]), max: Number(match[3]), step: Number(match[4]) }));
const sculptGroups = Array.from(Block(host, "SCULPT_GROUPS").matchAll(/\[ '(\w+)', ([^\n]+) \]/gu), match => ({ title: match[1], code: match[2] }));

const sexField = host.match(/options: (\[[^\]]+\])\.map\(value => \(\{ value, label: value === 'female' \? '(\w+)' : '(\w+)' \}\)\)/u);
const amount = Numbers(host, /label: 'Expression amount', type: 'number', value: state\.faceAmount, min: ([\d.]+), max: ([\d.]+), step: ([\d.]+) \}/u);
const breathing = Numbers(host, /label: 'Breathing amount', type: 'number', value: state\.breathing, min: ([\d.]+), max: ([\d.]+), step: ([\d.]+) \}/u);

const menu = name => Array.from(scene.match(new RegExp("this\\.background" + name + " = this\\.Select\\('" + name + "', \\[ (.+) \\]\\);", "u"))[1]
    .matchAll(/\[ '(\w+)', '(\w+)' \]/gu), match => ({ name: match[1], label: match[2] }));

const fieldLabels = {};
const files = execFileSync("git", [ "-C", fileURLToPath(RUNTIME), "ls-tree", "--name-only", RUNTIME_COMMIT, "src/character/application/" ], { encoding: "utf8" })
    .split("\n").filter(path => /\/CjsPaperDoll\w+\.js$/u.test(path));
for (const path of files)
{
    const labels = {};
    for (const match of Show(RUNTIME, RUNTIME_COMMIT, path).matchAll(/@meta\.ui\.description\("([^"]*)"\)\s*\n\s*(\w+)\s*=/gu)) labels[match[2]] = match[1];
    if (Object.keys(labels).length > 0) fieldLabels[path.slice(path.lastIndexOf("/CjsPaperDoll") + "/CjsPaperDoll".length, -3)] = labels;
}

WriteFixture("panel-doors", "old-panel-literals", {
    capturedFrom: [
        "graphene TrinityCharacter.js " + GRAPHENE_COMMIT + ": SECTIONS (:105), OUTFIT (:185), SCULPT_RANGE (:197), SCULPT_GROUPS (:204), RANGES (:245), "
            + "the stage (:1458-1461, 1470), the sex field (:2015), the amounts (:2040, 2042), the Shape split (:3049-3050), the Morphs labels (:2987-2991, 3011)",
        "graphene SceneLoader.js " + GRAPHENE_COMMIT + ": the background fit and wrap menus (:226, 243)",
        "runtime " + RUNTIME_COMMIT + " src/character/application/CjsPaperDoll*.js: each class's @meta.ui.description field labels"
    ],
    script: "test/character/avatar/fixtures/capture/panel-literals.mjs"
}, {
    sections,
    outfit,
    ranges,
    sculptRange: Numbers(host, /const SCULPT_RANGE = ([\d.]+);/u)[0],
    sculptGroups,
    shapeSplit: /set\(shape\.thin, Math\.max\(0, -weight\)\);\s*set\(shape\.fat, Math\.max\(0, weight\)\);/u.test(host),
    sexes: JSON.parse(sexField[1].replaceAll("'", '"')),
    sexLabels: { female: sexField[2], male: sexField[3] },
    morphsLabels: {
        shape: host.includes("key: 'group-Shape', label: 'Shape'") ? "Shape" : null,
        weight: host.includes("key: 'weight', label: 'Weight'") ? "Weight" : null,
        muscularity: host.includes("key: 'muscularity', label: 'Muscularity'") ? "Muscularity" : null,
        fitting: host.includes("key: 'group-Fitting', label: 'Fitting'") ? "Fitting" : null
    },
    amountRanges: { expression: { min: amount[0], max: amount[1], step: amount[2] }, breathing: { min: breathing[0], max: breathing[1], step: breathing[2] } },
    stage: {
        sunDirection: Numbers(host, /vec3\.fromValues\((-?[\d.]+), (-?[\d.]+), (-?[\d.]+)\)\);\n\s*scene\.sunDiffuseColor/u),
        sunDiffuseColor: Numbers(host, /scene\.sunDiffuseColor\.set\(\[ ([\d.]+), ([\d.]+), ([\d.]+), ([\d.]+) \]\)/u),
        sunSpecularColor: Numbers(host, /scene\.sunSpecularColor\.set\(\[ ([\d.]+), ([\d.]+), ([\d.]+), ([\d.]+) \]\)/u),
        ambientColor: Numbers(host, /scene\.ambientColor\.set\(\[ ([\d.]+), ([\d.]+), ([\d.]+), ([\d.]+) \]\)/u),
        clearColor: Numbers(host, /clear: runtime\.vec4\.fromValues\(([\d.]+), ([\d.]+), ([\d.]+), ([\d.]+)\)/u)
    },
    backdropFits: menu("Fit"),
    backdropWraps: menu("Wrap"),
    fieldLabels
});
