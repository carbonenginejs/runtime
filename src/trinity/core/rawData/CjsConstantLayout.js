import { meta } from "#schema";
// The shared machinery behind the constant-data catalogs.
//
// C++ gets a struct's layout free from the type system, so Carbon never
// declares one; JavaScript has to. Two catalogs need the same declaration
// vocabulary and the same resolver - CjsPerObjectLayouts (per draw) and
// CjsPerFrameLayouts (per frame) - so it lives here rather than being forked.
//
// Carbon uploads both kinds by memcpy'ing the C++ struct straight into the
// constant buffer, so the C++ declaration order IS the byte layout the shader
// reads. Field ORDER and field SIZE are therefore the entire binding contract:
// renaming a field is safe, reordering or resizing one silently shifts every
// field after it.
//
// ONE CLASS, NOT A MODULE OF FREE FUNCTIONS. The vocabulary and the resolver
// belong to the same owner and are reached through it, so the two lookup tables
// that are nobody else's business - lanes per type, and the encoder kind per
// type - are private statics rather than a wider export surface.


/**
 * Declared C++ member types. String values rather than ordinals so a typo
 * throws at lookup instead of silently packing wrong, and a layout dump reads
 * `"matrix4"` rather than `3`.
 */
const TYPES = Object.freeze({
    /** 16 floats. Stored transposed; written with SetAndTranspose. */
    MATRIX4: "matrix4",

    /** 4 floats. */
    QUATERNION: "quaternion",

    /** 4 floats. */
    VECTOR4: "vector4",

    /** 4 floats - Carbon `Color` (BlueVectorTypes.h:46: `float r, g, b, a`). */
    COLOR: "color",

    /** 3 floats. */
    VECTOR3: "vector3",

    /** 2 floats. */
    VECTOR2: "vector2",

    /** 1 float. */
    FLOAT: "float",

    /** 1 lane, bit-cast into the buffer's Uint32 view. */
    UINT32: "uint32",

    /** 1 lane, two's-complement bit-cast. */
    INT32: "int32"
});


/**
 * The declaration vocabulary and the resolver for both constant-data catalogs.
 *
 * Statics only: it is never instantiated, because it owns no state. A catalog
 * declares its groups, calls `BuildLayouts` once, and hands the result to
 * `ToRawLayout` when RawData asks for a struct.
 */
export class CjsConstantLayout
{

    /** Declared C++ member types. */
    static Types = TYPES;

    /** Which stages each buffer key binds to. */
    static Stages = Object.freeze({
        vs: Object.freeze(["vs"]),
        ps: Object.freeze(["ps"]),
        shared: Object.freeze(["vs", "ps"])
    });

    /** The neutral for a `vector4` field. */
    static Zero4 = Object.freeze([0, 0, 0, 0]);

    /** The neutral for a `matrix4` field. */
    static Identity = Object.freeze([
        1, 0, 0, 0,
        0, 1, 0, 0,
        0, 0, 1, 0,
        0, 0, 0, 1
    ]);

    /** Float lanes per declared type. */
    static _lanes = Object.freeze({
        [TYPES.MATRIX4]: 16,
        [TYPES.QUATERNION]: 4,
        [TYPES.VECTOR4]: 4,
        [TYPES.COLOR]: 4,
        [TYPES.VECTOR3]: 3,
        [TYPES.VECTOR2]: 2,
        [TYPES.FLOAT]: 1,
        [TYPES.UINT32]: 1,
        [TYPES.INT32]: 1
    });

    /**
     * Declared type -> the encoder kind that writes its bytes. These are the
     * string values of `RawDataType`, written literally rather than imported so
     * this module stays free of a cycle (RawData imports the catalogs, which
     * import this). Anything absent encodes as `"vector"`.
     */
    static _encodings = Object.freeze({
        [TYPES.MATRIX4]: "matrix",
        [TYPES.UINT32]: "uint",
        [TYPES.INT32]: "int"
    });

    /**
     * Resolves every group's buffers into flat, offset-bearing layouts, keyed by
     * struct name. `owner` names the calling catalog so a thrown message points
     * at the file to fix.
     *
     * Each layout also keeps, as `raw`, the form RawData consumes (`ToRawLayout`),
     * made here once: a struct's layout is its type's, as Carbon's per-object
     * structs are C++ structs laid out at compile time (`EveSpaceObjectVSData`,
     * EveSpaceObject2.h:102), each object holding only its data. Every record of a
     * struct shares it, and nothing that receives it writes to it.
     *
     * @param {object} groups The catalog: group name to stage key to buffer declaration.
     * @param {string} owner The calling catalog's name, used in error messages.
     * @returns {Map<string, object>} The resolved layouts by struct name, each with its `raw` form.
     * @throws {Error} For a duplicate struct name or an invalid field.
     */
    static BuildLayouts(groups, owner)
    {
        const layouts = new Map();

        for (const [group, buffers] of Object.entries(groups))
        {
            for (const [key, buffer] of Object.entries(buffers))
            {
                if (layouts.has(buffer.struct))
                {
                    throw new Error(`${owner}: duplicate struct name "${buffer.struct}"`);
                }

                const layout = CjsConstantLayout._ResolveLayout(group, key, buffer, owner);
                layout.raw = CjsConstantLayout.ToRawLayout(layout);
                layouts.set(buffer.struct, layout);
            }
        }

        return layouts;
    }

    /**
     * A resolved layout in the shape RawData consumes: float offsets keyed by
     * name, plus the stride, stages, and the defaults to apply on allocation.
     *
     * A default on an array field is repeated across every element: the neutral
     * for a slot - identity for an unused custom mask - applies to every slot,
     * not just the first.
     *
     * @param {object} layout A resolved layout.
     * @returns {{fields: object, stride: number, stages: string[], defaults: Array<{offset: number, values: Array<number>}>}} The RawData layout.
     */
    static ToRawLayout(layout)
    {
        const fields = {};
        const defaults = [];

        for (const field of layout.fields.values())
        {
            fields[field.name] = {
                offset: field.offset,
                size: field.size,
                elements: field.count,
                encoding: CjsConstantLayout._encodings[field.type] ?? "vector"
            };

            if (field.default)
            {
                defaults.push({
                    offset: field.offset,
                    values: field.count > 1
                        ? Array.from({ length: field.count }, () => [ ...field.default ]).flat()
                        : [ ...field.default ]
                });
            }
        }

        return { fields, stride: layout.stride, stages: layout.stages, defaults };
    }

    /**
     * Lays out one buffer, asserting Carbon's two register invariants.
     *
     * @param {string} group The group name.
     * @param {string} key The stage key.
     * @param {object} buffer The buffer declaration: struct name and fields.
     * @param {string} owner The calling catalog's name, used in error messages.
     * @returns {object} The resolved layout: struct, group, key, stages, fields, stride and register count.
     * @throws {Error} For an unknown field type or a field that breaks the register invariants.
     */
    static _ResolveLayout(group, key, buffer, owner)
    {
        const fields = new Map();
        let offset = 0;

        for (const [name, declared] of Object.entries(buffer.fields))
        {
            const lanes = CjsConstantLayout._lanes[declared.type];

            if (lanes === undefined)
            {
                throw new Error(`${owner}: ${buffer.struct}.${name} has unknown type "${declared.type}"`);
            }

            const count = declared.count ?? 1;

            // Carbon hand-pads these structs so no float4-sized member ever needs
            // implicit padding. A catalog entry that breaks that is wrong, so it
            // fails loud rather than silently inserting a gap.
            if (lanes >= 4 && offset % 4)
            {
                throw new Error(
                    `${owner}: ${buffer.struct}.${name} would start at float ${offset}, `
                    + "which is not a register boundary"
                );
            }

            fields.set(name, {
                name,
                type: declared.type,
                offset,
                size: lanes,
                count,
                default: declared.default ?? null,
                isMatrix: declared.type === TYPES.MATRIX4,
                isInteger: declared.type === TYPES.UINT32 || declared.type === TYPES.INT32
            });

            offset += lanes * count;
        }

        // Tr2PerObjectData.h:57 - "Size of per-object data must be a multiple of
        // Vector4". The same holds for a per-frame buffer's registers. Reproduced
        // so a bad catalog entry fails at build, not on screen.
        if (offset % 4)
        {
            throw new Error(
                `${owner}: ${buffer.struct} is ${offset} floats, not a multiple of Vector4`
            );
        }

        return {
            struct: buffer.struct,
            group,
            key,
            stages: CjsConstantLayout.Stages[key] ?? CjsConstantLayout.Stages.vs,
            fields,
            stride: offset,
            registerCount: offset / 4
        };
    }
}

meta.define("CjsConstantLayout")(CjsConstantLayout);
