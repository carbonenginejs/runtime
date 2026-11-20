// Captures the old side of catalogue.test.js's "every rule and default the data took over equals today's source of it":
// each paper doll part class's statics (`CjsPaperDollDefinition`), the bake order by its classes' layer ranks, today's
// target order (`CjsPaperDollInstance.targetOrder`), the paper doll enums, today's default DNA
// (`CjsCharacterLibraryManager.defaultPaperDoll`) and the literals the test read from today's source text.
//
// Run from the runtime folder: node test/character/avatar/fixtures/capture/catalogue.mjs
import { readFileSync } from "node:fs";
import {
    CjsCharacterLibraryManager, CjsPaperDollDefinition, CjsPaperDollInstance, PaperDollBlend, PaperDollPalettes, PaperDollTarget
} from "../../../../../npm/dist/character/index.js";
import { WriteFixture } from "./fixture.mjs";

/** The one match group of a pattern in a runtime character source file's text. */
function SourceValue(path, pattern)
{
    const match = readFileSync(new URL("../../../../../src/character/" + path, import.meta.url), "utf8").match(pattern);
    if (match === null) throw new Error(path + " no longer holds " + pattern);
    return match[1];
}

/** PaperDollTarget bits as target names, in the enum's order. */
function TargetNames(bits)
{
    return Object.keys(PaperDollTarget).filter(name => (bits & PaperDollTarget[name]) !== 0);
}

const definition = new CjsPaperDollDefinition();
const parts = {};
for (const name of CjsPaperDollDefinition.parts)
{
    const part = definition[name], Class = part.constructor;
    parts[name] = {
        targets: Class.targets, blend: Class.blend, palettes: Class.palettes, weighted: Class.weighted === true, carrier: Class.carrier === true,
        shapeDependent: Class.shapeDependent, optionNamesPalette: Class.optionNamesPalette, paletteSpecular: Class.paletteSpecular,
        secondaryPalettes: Class.secondaryPalettes, overridable: part.overridable
    };
}
const bakeOrder = [ ...CjsPaperDollDefinition.parts ].sort((a, b) =>
    (definition[a].constructor.layer ?? -Infinity) - (definition[b].constructor.layer ?? -Infinity) || 0);
const channels = path => JSON.parse(SourceValue(path, /const CHANNELS = (\[[^\]]*\]);/u));
const sexes = SourceValue("factory/CjsCharacterFactory.js", /if \(recipeSex !== ("[a-z]+" && recipeSex !== "[a-z]+")\)/u)
    .split(" && recipeSex !== ").map(value => JSON.parse(value));

WriteFixture("catalogue", "old-rules", {
    capturedFrom: [
        "CjsPaperDollDefinition (parts, each part class's statics and overridable)", "CjsPaperDollInstance.targetOrder",
        "PaperDollTarget, PaperDollBlend, PaperDollPalettes", "CjsCharacterLibraryManager.defaultPaperDoll",
        "source text: library/CjsCharacterLibraryManager.js nude suffix, factory/CjsCharacterFactory.js archetype category and sexes, "
            + "application/composers/CjsPaperDoll{Surface,Eyes}Composer.js CHANNELS"
    ],
    script: "test/character/avatar/fixtures/capture/catalogue.mjs"
}, {
    enums: { PaperDollTarget, PaperDollBlend, PaperDollPalettes },
    parts,
    nudeSuffix: SourceValue("library/CjsCharacterLibraryManager.js", /lower\.endsWith\("([^"]+)"\) \? \{ category, option: null, nude: true \}/u),
    archetypePartCategory: SourceValue("factory/CjsCharacterFactory.js", /found\.category === "([^"]+)"/u),
    archetypeMemberType: typeof definition.archetype,
    bakeOrder,
    targetOrder: CjsPaperDollInstance.targetOrder.map(({ target, binding, whenSelected, reads }) =>
        ({ target: TargetNames(target)[0], binding, whenSelected, reads: TargetNames(reads) })),
    channels: { SURFACE: channels("application/composers/CjsPaperDollSurfaceComposer.js"), EYES: channels("application/composers/CjsPaperDollEyesComposer.js") },
    sexes,
    defaults: Object.fromEntries(sexes.map(sex => [ sex, CjsCharacterLibraryManager.defaultPaperDoll(sex) ]))
});
