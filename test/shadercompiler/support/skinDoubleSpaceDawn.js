// The shipped two-material skin's inputs that its two V5 space entries' Dawn tests share
// (interior-skin-double-space-shipped.test.js and interior-skin-double-transparent-space-shipped.test.js): the
// shipped container, its Main pixel stage's texture order, the per-pixel maps and the material.
import { hash, texture, skinMaps } from "./skinSpaceDawn.js";

export const SHIPPED = "res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_double.sm_depth";

/**
 * The per-pixel maps: the skin's maps, with NormalMap's alpha (the material mask) at the weights where it switches
 * and between, and FresnelLookupMap random.
 *
 * @param {number} seed The hash seed.
 * @param {{ specular?: boolean }} options Whether SpecularMap has colour (else only its alpha).
 * @returns {import("./skinSpaceDawn.js").SkinMaps} The texture views by name, and which pixels have the CE-284
 *   normal.
 */
export function makeMaps(seed, { specular = true } = {})
{
    const r = (x, y, k) => hash(x, y, seed + k);
    const weights = [ 0, 0.2, 0.45, 0.5, 0.55, 0.8, 0.85, 0.9, 1 ];
    const made = skinMaps(seed, { specular, normalAlpha: (x, y) => (r(x, y, 1) < 0.5 ? weights[Math.floor(r(x, y, 2) * weights.length)] : r(x, y, 3)) });
    const fresnel = new Float32Array(16 * 32 * 4);
    for (let i = 0; i < 16 * 32; i++) fresnel.set([ hash(i, 0, seed + 30), hash(i, 1, seed + 31), 0, 1 ], i * 4);
    made.maps.FresnelLookupMap = texture("rgba32float", 16, 32, fresnel, 16);
    return made;
}

// The material, the same on both sides.
export const MATERIAL = {
    MaterialSpecularCurve: [ 0.35, 40, 0.7, 0 ],
    MaterialCutoutColor: [ 0.6, 0.3, 0.2, 1.6 ],
    MaterialSpecularFactors: [ 0.9, 0.6, 0, 0 ],
    WrinkleDarkeningFactor: [ 0.8, 0.6, 0, 0 ],
    WrinkleNormalStrength1: [ 0.3, 0.2, 0.1, 0.4 ],
    WrinkleNormalStrength2: [ 0.1, 0.3, 0.2, 0.1 ],
    WrinkleNormalStrength3: [ 0.2, 0.1, 0.3, 0.2 ],
    WrinkleParams: [ 0.9, 0.7, 0, 0 ],
    SkinGlowSpecularAlpha: [ 0.4 ],
    SkinGlowColor: [ 0.7, 0.4, 0.2, 1 ],
    MaterialSpecularColor: [ 0.8, 0.7, 0.6, 1 ],
    MaterialLibraryID: [ 5, 0, 0, 0 ],
    Material2SpecularFactors: [ 0.5, 1.2, 0, 0 ],
    Material2SpecularCurve: [ 6, 24, 0.8, 0 ],
    Material2SpecularColor: [ 0.5, 0.6, 0.9, 1 ],
    Material2LibraryID: [ 17, 0, 0, 0 ]
};

// The first material's and the second's inputs swapped: a negative control.
export const SWAPPED = {
    MaterialSpecularCurve: MATERIAL.Material2SpecularCurve,
    Material2SpecularCurve: MATERIAL.MaterialSpecularCurve,
    MaterialSpecularFactors: MATERIAL.Material2SpecularFactors,
    Material2SpecularFactors: MATERIAL.MaterialSpecularFactors,
    MaterialSpecularColor: MATERIAL.Material2SpecularColor,
    Material2SpecularColor: MATERIAL.MaterialSpecularColor,
    MaterialLibraryID: MATERIAL.Material2LibraryID,
    Material2LibraryID: MATERIAL.MaterialLibraryID
};

// The shipped Main pixel stage's textures, t0 on: the material maps, then the scene's four held at 1 and one at 0.3,
// then FresnelLookupMap and CutMaskMap.
export const SHIPPED_TEXTURES = [ "NormalMap", "WrinkleNormalMap", "WrinkleNormalCorrectionMap", "WrinkleDiffuseMap", "WrinkleZoneMap", "SpecularMap", "DiffuseMap", "one", "one", "one", "one", "noise", "FresnelLookupMap", "CutMaskMap" ];
