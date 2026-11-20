// Captures the old side of stage-doors.test.js, from the lists catalogue-stage.test.js's fixture recorded
// (`catalogue-stage/old-stage.json.gz`: today's `CjsCharacterLibraryManager.ListLightNames` and
// `CjsCharacterBackdrops.list`), so it needs no content:
// - Graphene's stage menus as Graphene builds them today (graphene `TrinityCharacter.js`, commit 73257b5): the rig map
//   and its default (:1375-1377), the rig menu (:2233) and the backdrop options (:764-769), each copied below verbatim;
// - `CjsCharacterBackdrops`' literals (effectPath, fits, wraps, the `_check` defaults);
// - for every backdrop and every placement in PLACEMENTS, the effect `CjsCharacterBackdrops.apply` sets on a new
//   interior scene; for the first backdrop, the effect after `SetPlacement` with each placement in turn; and what
//   `apply` with "" leaves.
// An effect is recorded as its effect path, its resources (name and path) and its parameters (name and value).
//
// Headless on the Trinity stub. Run from the runtime folder: node test/character/avatar/fixtures/capture/stage-doors.mjs
import { CjsCharacterBackdrops, Tr2InteriorScene } from "../../../../../npm/dist/character/index.js";
import { InitializeTrinityStub } from "../../../../support/trinityStub.js";
import { ReadFixture } from "../readFixture.js";
import { WriteFixture } from "./fixture.mjs";

InitializeTrinityStub();

const stage = ReadFixture("catalogue-stage", "old-stage");
const names = stage.answer.lightSetNames.creator;
const backdrops = stage.answer.backdrops;

/**
 * The placements each backdrop is applied with: none, every fit with every wrap (each with its own offset, scale and
 * colour), Graphene's default with the stage's clear colour (`TrinityCharacter.js:691, 2264-2268`), and two partial ones.
 */
const PLACEMENTS = [ {} ];
let i = 0;
for (const fit of [ "stretch", "cover", "contain" ])
{
    for (const wrap of [ "border", "clamp", "repeat", "mirror" ])
    {
        i++;
        PLACEMENTS.push({ fit, wrap, offset: [ i / 16, -i / 32 ], scale: [ 1 + i / 8, 1 - i / 64 ], color: [ i / 12, 0.5, 1 - i / 12, 1 ] });
    }
}
PLACEMENTS.push({ fit: "cover", wrap: "border", offset: [ 0, 0 ], scale: [ 1, 1 ], color: [ .04, .055, .08, 1 ] });
PLACEMENTS.push({ wrap: "mirror" });
PLACEMENTS.push({ fit: "contain", offset: [ 0.25, -0.5 ] });

/**
 * An effect as the test compares it.
 * @param {object|null} effect The effect.
 * @returns {object|null}
 */
function Effect(effect)
{
    if (effect === null) return null;
    return {
        effectFilePath: effect.effectFilePath,
        resources: Array.from(effect.resources, resource => ({ name: resource.name, resourcePath: resource.resourcePath })),
        parameters: Array.from(effect.parameters, parameter => ({ name: parameter.name, value: Array.from(parameter.value) }))
    };
}

// Graphene's rig map, default and menu (TrinityCharacter.js:1375-1377, 2233), verbatim.
const rigs = new Map(names.map(name => [ name.slice(name.lastIndexOf('/') + 1, -'.yaml'.length), name ]));
if (!rigs.has('default')) throw Error('The creator light set has no default rig');
const defaultRig = rigs.get('default');
const rigOptions = Array.from(rigs.keys(), value => ({ label: value, value }));

// Graphene's backdrop options (TrinityCharacter.js:766-768), verbatim, over the old list.
const label = name => /^\d+$/u.test(name) ? 'Background ' + name : name.replace(/_/gu, ' ').replace(/^./u, first => first.toUpperCase());
const backdropOptions = backdrops.map(({ name, path }) => ({ label: label(name), value: path }));

// Every backdrop with every placement.
const applied = {};
for (const backdrop of backdrops)
{
    applied[backdrop.name] = PLACEMENTS.map(placement => Effect(CjsCharacterBackdrops.apply(new Tr2InteriorScene(), backdrop.path, placement)));
}

// One backdrop placed with each placement in turn, then cleared.
const scene = new Tr2InteriorScene();
CjsCharacterBackdrops.apply(scene, backdrops[0].path);
const placed = PLACEMENTS.map(placement => Effect(CjsCharacterBackdrops.SetPlacement(scene, placement)));
const cleared = { returned: CjsCharacterBackdrops.apply(scene, ""), backgroundEffect: scene.backgroundEffect };

WriteFixture("stage-doors", "old-stage-doors", {
    capturedFrom: [
        "graphene TrinityCharacter.js 73257b5: rig map, default rig and menu (:1375-1377, 2233), BackdropOptions (:764-769), over catalogue-stage/old-stage",
        "CjsCharacterBackdrops: effectPath, fits, wraps, _check({}), apply and SetPlacement"
    ],
    script: "test/character/avatar/fixtures/capture/stage-doors.mjs", clientBuild: stage.clientBuild
}, {
    lightSet: "creator", defaultRig, rigOptions: rigOptions.map(option => ({ label: option.label, path: rigs.get(option.value) })), backdropOptions,
    effectPath: CjsCharacterBackdrops.effectPath, fits: { ...CjsCharacterBackdrops.fits }, wraps: { ...CjsCharacterBackdrops.wraps },
    defaultPlacement: CjsCharacterBackdrops._check({}), placements: PLACEMENTS, applied, placed, cleared
});
process.exit(0);
