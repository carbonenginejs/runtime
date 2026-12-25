// The registered name of a class, read from the constructor alone.
//
// Minification renames classes, so `constructor.name` is wrong in a shipped
// bundle. The persistent name lives on the constructor: a define (`meta.define`,
// `be.define` and the interface defines) stamps `CJS_CLASS_NAME`, and nothing else
// names a class. A resource class needs no name, a format's name is its CjsFormat
// ID, and a class never exposed to the graph has none. Reading it needs nothing
// else, so this module imports nothing: every layer that names a class reaches it
// without a cycle.

/**
 * Registered-name brand. The global-registry key lets a second copy of the
 * runtime read a name the first stamped.
 */
export const CJS_CLASS_NAME = Symbol.for("carbonenginejs.className");

/**
 * The nearest registered name on a constructor's chain: the nearest own
 * `CJS_CLASS_NAME` stamp.
 *
 * @param {Function} Constructor Class to name.
 * @returns {string|null} The registered name, or `null`.
 */
export function getRegisteredClassName(Constructor)
{
    let current = Constructor;
    while (typeof current === "function")
    {
        if (Object.hasOwn(current, CJS_CLASS_NAME))
        {
            return current[CJS_CLASS_NAME];
        }
        current = Object.getPrototypeOf(current);
    }
    return null;
}

/**
 * The class's own registered name: its own `CJS_CLASS_NAME` stamp. A class name is defined only on its own class
 * and nothing inherits it, so a class its define has not named yet has none,
 * whatever its parent is called.
 *
 * @param {Function} Constructor Class to name.
 * @returns {string|null} Its own name, or `null`.
 */
export function getOwnClassName(Constructor)
{
    return Object.hasOwn(Constructor, CJS_CLASS_NAME) ? Constructor[CJS_CLASS_NAME] : null;
}

/**
 * Require a stable declared name wherever a class name becomes data.
 * @param {Function} Constructor Class to name.
 * @returns {string} The registered class name.
 * @throws {TypeError} When no define has named the class.
 */
export function requireRegisteredClassName(Constructor)
{
    const name = getRegisteredClassName(Constructor);
    if (!name) throw new TypeError("Class identity requires a define (meta.define or be.define).");
    return name;
}
