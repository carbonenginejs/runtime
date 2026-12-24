import { pathToFileURL, fileURLToPath } from "node:url";
import path from "node:path";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const dist = path.join(root, "npm", "dist");
export const runtime = module => import(pathToFileURL(path.join(dist, module)));
export const classes = await import(pathToFileURL(path.join(dist, "character/avatar/library-next/index.js")));
export const { ClassInfo } = await import(pathToFileURL(path.join(dist, "blue/exposure/ClassInfo.js")));
const { EDITFLAGS, VARTYPE } = await import(pathToFileURL(path.join(dist, "blue/exposure/consts/index.js")));
export function loadLibrary()
{
    return { ...classes, library: new classes.CjsAvatarNextLibrary(), CjsAvatarPartData: classes.CjsAvatarNextPartData };
}
export function carries(expected, actual, member = null)
{
    if (Array.isArray(expected))
    {
        if (actual instanceof Float32Array) return expected.length === actual.length && expected.every((v, i) => Math.fround(v) === actual[i]);
        return (Array.isArray(actual) || ArrayBuffer.isView(actual)) && expected.length === actual.length && expected.every((v, i) => carries(v, actual[i]));
    }
    if (expected !== null && typeof expected === "object")
    {
        if (actual === null || typeof actual !== "object") return false;
        const info = ClassInfo.findNearest(actual.constructor);
        return Object.keys(expected).every(key => key === "_type" ? info.classId === expected[key] : carries(expected[key], actual[key], info === null ? null : info.GetEntry(key, EDITFLAGS.PERSIST, ClassInfo.RowMask.BLUE | ClassInfo.RowMask.BLUE_IMPOSTER)));
    }
    // Graph hydration uses Carbon FLOAT storage; compare its exact float32 representation.
    return Object.is(expected, actual) || (member?.type === VARTYPE.FLOAT && Object.is(Math.fround(expected), actual));
}
export const plainStrings = list => list.map(entry => entry.str);
export function engineValues(key, value)
{
    const omitted = { animationLayers: [ "title", "layerClass" ], sculptControls: [ "title" ], sculptGroups: [ "title" ] }[key];
    return omitted ? value.map(row => Object.fromEntries(Object.entries(row).filter(([name]) => !omitted.includes(name)))) : value;
}
