import { meta } from "#schema";

import { mat4 } from "#math/mat4";

/**
 * CPU-only mapping from animation-rig world transforms to a render-rig skinning palette. `Update` writes the palette
 * it holds in place each frame, and `GetPalette` hands out that one array; `Bind` makes a new one when the binding
 * changes.
 */
export class CjsCharacterRigBinding
{
    /** @type {string[]} The animation rig's bone names, in the order its transforms come (`Bind`). */
    _animationBoneNames = [];

    /** @type {boolean} Whether `Bind` has run: `Update` refuses before it, and `Reset` clears it. */
    _bound = false;

    /** @type {Int32Array} Each animation bone's render-joint index, -1 for a bone the render rig lacks. */
    _mapping = new Int32Array();

    /** @type {Float32Array} The skinning palette: a 3x4 matrix per animation bone, the bind pose for an unmapped one. */
    _palette = new Float32Array();

    /** @type {object[]} The render rig's joints, each with its name and inverse world transform (`Bind`). */
    _renderJoints = [];

    /** @type {number} Changes each time `Bind` or `Reset` changes the binding (`GetRevision`). */
    _revision = 0;

    /** One palette entry's bind pose: the identity's first three rows. */
    static identityPalette = [
        1, 0, 0, 0,
        0, 1, 0, 0,
        0, 0, 1, 0
    ];

    /** Scratch for `Update`'s per-bone product. */
    static scratch = { mat4_0: mat4.create() };

    /**
     * Binds exact animation-bone names to render joints and resets the palette to bind pose. Each animation bone maps
     * to the render joint of the same name, or -1 where the render rig has none. A bind with the joints and names
     * already bound changes nothing.
     * @param {Array<{ name: string, inverseWorldTransform: ArrayLike<number> }>} renderJoints The render rig's joints,
     *   each with its name and inverse world transform (`readRenderJoints`).
     * @param {string[]} animationBoneNames The animation rig's bone names, in the order its transforms come.
     * @returns {boolean} True when the binding changed; false when it was already bound to the same joints and names.
     * @throws {TypeError|Error} For joints or names that `readRenderJoints` or `readBoneNames` refuses.
     */
    Bind(renderJoints, animationBoneNames)
    {
        const nextRenderJoints = CjsCharacterRigBinding.readRenderJoints(renderJoints);
        const nextAnimationBoneNames = CjsCharacterRigBinding.readBoneNames(animationBoneNames, "animation rig");

        if (this._bound
            && CjsCharacterRigBinding.jointsEqual(this._renderJoints, nextRenderJoints)
            && CjsCharacterRigBinding.namesEqual(this._animationBoneNames, nextAnimationBoneNames))
        {
            return false;
        }

        const renderIndices = new Map(nextRenderJoints.map((joint, index) => [ joint.name, index ]));
        const mapping = Int32Array.from(nextAnimationBoneNames,
            name => renderIndices.has(name) ? renderIndices.get(name) : -1);

        this._renderJoints = nextRenderJoints;
        this._animationBoneNames = nextAnimationBoneNames;
        this._mapping = mapping;
        this._palette = new Float32Array(mapping.length * 12); // alloc: once per binding
        CjsCharacterRigBinding.fillIdentity(this._palette);
        this._bound = true;
        this._revision++;
        return true;
    }

    /**
     * Writes the palette from animation-rig world transforms, one per animation bone in `Bind`'s order, or the bind
     * pose for null. An unmapped bone keeps its bind pose.
     * @param {Array<mat4>|null} animationTransforms Each animation bone's world transform, in `Bind`'s order; null
     *   sets every entry to the bind pose.
     * @returns {void}
     * @throws {Error} Before `Bind` has run, or after `Reset`.
     */
    Update(animationTransforms)
    {
        if (!this._bound)
        {
            throw new Error("Character rig binding must be bound before it can be updated");
        }

        const palette = this._palette;
        if (animationTransforms === null)
        {
            CjsCharacterRigBinding.fillIdentity(palette);
            return;
        }

        const mat4_0 = CjsCharacterRigBinding.scratch.mat4_0, mapping = this._mapping;
        for (let index = 0; index < mapping.length; index++)
        {
            const renderIndex = mapping[index];
            if (renderIndex < 0) continue;

            mat4.multiply(mat4_0, animationTransforms[index], this._renderJoints[renderIndex].inverseWorldTransform);
            CjsCharacterRigBinding.writePaletteMatrix(palette, index, mat4_0);
        }
    }

    /**
     * Returns the held 3x4 palette, one entry per animation-rig bone; `Update` rewrites it in place.
     * @returns {Float32Array} The palette itself, 12 floats per bone; empty before `Bind` and after `Reset`.
     */
    GetPalette()
    {
        return this._palette;
    }

    /**
     * Returns detached animation-rig to render-rig joint indices; -1 means unmapped.
     * @returns {Int32Array} A copy of the mapping, one render-joint index per animation bone.
     */
    GetAnimationToRenderMapping()
    {
        return new Int32Array(this._mapping);
    }

    /**
     * Returns a value that changes only when the rig binding changes or is reset.
     * @returns {number} The revision, raised by each `Bind` that changes the binding and each `Reset` that clears one.
     */
    GetRevision()
    {
        return this._revision;
    }

    /**
     * Clears the rig binding and palette.
     * @returns {boolean} True when a binding was cleared; false when none was bound.
     */
    Reset()
    {
        if (!this._bound)
        {
            return false;
        }

        this._animationBoneNames = [];
        this._renderJoints = [];
        this._mapping = new Int32Array();
        this._palette = new Float32Array();
        this._bound = false;
        this._revision++;
        return true;
    }

    /**
     * Reads a render rig: each joint's name, unique and non-empty, and its inverse world transform.
     * @param {Array<{ name: string, inverseWorldTransform: ArrayLike<number> }>} values The joints.
     * @returns {Array<{ name: string, inverseWorldTransform: Float32Array }>}
     * @throws {TypeError|Error} For a joint that is not an object, a bad name or matrix, or a repeated name.
     */
    static readRenderJoints(values)
    {
        if (!Array.isArray(values))
        {
            throw new TypeError("Character render rig must be an array");
        }

        const names = new Set();
        return values.map((value, index) =>
        {
            if (!value || typeof value !== "object" || Array.isArray(value))
            {
                throw new TypeError(`Character render joint ${index} must be an object`);
            }

            const name = CjsCharacterRigBinding.readBoneName(value.name, `render joint ${index}`);

            if (names.has(name))
            {
                throw new Error(`Character render rig contains duplicate bone name "${name}"`);
            }
            names.add(name);

            return {
                name,
                inverseWorldTransform: CjsCharacterRigBinding.readMatrix(
                    value.inverseWorldTransform,
                    `render joint "${name}" inverse world transform`
                )
            };
        });
    }

    /**
     * Reads a rig's bone names, each unique and non-empty.
     * @param {string[]} values The names.
     * @param {string} label The rig, for messages.
     * @returns {string[]}
     * @throws {TypeError|Error} For a list that is not an array, a bad name, or a repeated name.
     */
    static readBoneNames(values, label)
    {
        if (!Array.isArray(values))
        {
            throw new TypeError(`Character ${label} bone names must be an array`);
        }

        const names = new Set();
        return values.map((value, index) =>
        {
            const name = CjsCharacterRigBinding.readBoneName(value, `${label} bone ${index}`);

            if (names.has(name))
            {
                throw new Error(`Character ${label} contains duplicate bone name "${name}"`);
            }
            names.add(name);
            return name;
        });
    }

    /**
     * Reads one bone name, trimmed.
     * @param {*} value The name.
     * @param {string} label The bone, for messages.
     * @returns {string}
     * @throws {TypeError} For an empty or non-string name.
     */
    static readBoneName(value, label)
    {
        if (typeof value !== "string" || !value.trim())
        {
            throw new TypeError(`Character ${label} name must be a non-empty string`);
        }

        return value.trim();
    }

    /**
     * Reads a 4x4 matrix into a new float array.
     * @param {ArrayLike<number>} value The matrix's 16 components.
     * @param {string} label The matrix, for messages.
     * @returns {Float32Array}
     * @throws {TypeError|RangeError} For a wrong length, a non-finite component, or one past float32 range.
     */
    static readMatrix(value, label)
    {
        if (!value || value.length !== 16)
        {
            throw new TypeError(`Character ${label} must contain 16 components`);
        }

        const result = new Float32Array(16);

        for (let index = 0; index < 16; index++)
        {
            const component = Number(value[index]);

            if (!Number.isFinite(component))
            {
                throw new TypeError(`Character ${label} must contain only finite components`);
            }

            result[index] = component;

            if (!Number.isFinite(result[index]))
            {
                throw new RangeError(`Character ${label} exceeds float32 range`);
            }
        }

        return result;
    }

    /**
     * Sets every palette entry to the bind pose.
     * @param {Float32Array} palette The palette.
     * @returns {void}
     */
    static fillIdentity(palette)
    {
        for (let offset = 0; offset < palette.length; offset += 12) palette.set(CjsCharacterRigBinding.identityPalette, offset);
    }

    /**
     * Writes one palette entry from a matrix.
     * @param {Float32Array} palette The palette.
     * @param {number} index The entry.
     * @param {mat4} value The matrix.
     * @returns {void}
     */
    static writePaletteMatrix(palette, index, value)
    {
        const offset = index * 12;

        // Carbon Float4x3 packs (_11,_21,_31,_41) per row (MatrixUtils.cpp:6-20),
        // which on the shared byte layout is the COLUMN stride (v[0],v[4],v[8],
        // v[12]) - the same 3x4 layout as granny_matrix_3x4 and the SOF layer's
        // packInstanceMatrix. Row-stride packing transposes the rotation block.
        palette[offset] = value[0];
        palette[offset + 1] = value[4];
        palette[offset + 2] = value[8];
        palette[offset + 3] = value[12];
        palette[offset + 4] = value[1];
        palette[offset + 5] = value[5];
        palette[offset + 6] = value[9];
        palette[offset + 7] = value[13];
        palette[offset + 8] = value[2];
        palette[offset + 9] = value[6];
        palette[offset + 10] = value[10];
        palette[offset + 11] = value[14];
    }

    /**
     * Whether two read render rigs are the same: names and inverse world transforms, in order.
     * @param {Array<{ name: string, inverseWorldTransform: Float32Array }>} left A rig.
     * @param {Array<{ name: string, inverseWorldTransform: Float32Array }>} right Another.
     * @returns {boolean}
     */
    static jointsEqual(left, right)
    {
        return left.length === right.length && left.every((joint, index) =>
            joint.name === right[index].name
            && CjsCharacterRigBinding.matrixEquals(joint.inverseWorldTransform, right[index].inverseWorldTransform));
    }

    /**
     * Whether two name lists are the same, in order.
     * @param {string[]} left A list.
     * @param {string[]} right Another.
     * @returns {boolean}
     */
    static namesEqual(left, right)
    {
        return left.length === right.length && left.every((value, index) => value === right[index]);
    }

    /**
     * Whether two 4x4 matrices are component for component equal.
     * @param {ArrayLike<number>} left A matrix.
     * @param {ArrayLike<number>} right Another.
     * @returns {boolean}
     */
    static matrixEquals(left, right)
    {
        for (let index = 0; index < 16; index++)
        {
            if (left[index] !== right[index])
            {
                return false;
            }
        }

        return true;
    }
}

meta.define("CjsCharacterRigBinding")(CjsCharacterRigBinding);
