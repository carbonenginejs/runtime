// Row lookups for tests: what a class's record (ClassInfo) holds under a member name. A test passes its own realm's
// ClassInfo and carbonTypeOfEntry (the built dist or src), so each lookup reads the records its classes were defined in.

/**
 * The row readers over one realm's class records.
 *
 * @param {Function} ClassInfo The realm's ClassInfo.
 * @param {(row: object) => object} carbonTypeOfEntry The realm's row type descriptor.
 * @returns {{rowsOf: Function, fieldRow: Function, fieldType: Function, memberRows: Function, propertyRows: Function, methodRow: Function}}
 *   The readers.
 */
export function classRows(ClassInfo, carbonTypeOfEntry)
{
    /**
     * Every row of a class: along its exposure chain (`parentClassInfo`), the class first, each level's exposed rows
     * (`memberTable`) and then its typed fields with no exposure (the CJS rows of `compiled.ownMembers`).
     *
     * @param {Function} Constructor The class.
     * @returns {object[]} The rows.
     */
    function rowsOf(Constructor)
    {
        const rows = [], listed = new Set();
        for (let level = ClassInfo.exposeToBlue(Constructor); level !== null; level = level.parentClassInfo)
        {
            for (const row of level.memberTable) { listed.add(row); rows.push(row); }
            for (const row of level.compiled.ownMembers) if (!listed.has(row)) rows.push(row);
        }
        return rows;
    }

    /**
     * The row a name names: the first row with that exposed name, else the row that stores the whole member under
     * that key; null when there is none.
     *
     * @param {Function} Constructor The class.
     * @param {string} name The exposed name or storage key.
     * @returns {object|null} The row.
     */
    function fieldRow(Constructor, name)
    {
        const rows = rowsOf(Constructor);
        return rows.find(row => row.name === name) ?? rows.find(row => row.key === name && row.index === -1) ?? null;
    }

    /**
     * The type descriptor of the row a name names (`carbonTypeOfEntry`), or null when there is no row.
     *
     * @param {Function} Constructor The class.
     * @param {string} name The exposed name or storage key.
     * @returns {object|null} The descriptor.
     */
    function fieldType(Constructor, name)
    {
        const row = fieldRow(Constructor, name);
        return row === null ? null : carbonTypeOfEntry(row);
    }

    /**
     * The rows the graph reads and writes for a class (`compiled.members`) that are not property rows.
     *
     * @param {Function} Constructor The class.
     * @returns {object[]} The rows.
     */
    function memberRows(Constructor)
    {
        return ClassInfo.exposeToBlue(Constructor).compiled.members.filter(row => row.role !== "property");
    }

    /**
     * The property rows (MAP_PROPERTY*) along a class's exposure chain, persisted or not.
     *
     * @param {Function} Constructor The class.
     * @returns {object[]} The rows.
     */
    function propertyRows(Constructor)
    {
        return rowsOf(Constructor).filter(row => row.role === "property");
    }

    /**
     * The method row a class's method table (`pyMethodTable`, the parents' appended) holds for a JS method, by its
     * key; null when the method is not exposed.
     *
     * @param {Function} Constructor The class.
     * @param {string} key The JS method name.
     * @returns {{name: string, key: string, origin: string, macro: (string|null), numOptional: number}|null} The row.
     */
    function methodRow(Constructor, key)
    {
        return ClassInfo.exposeToBlue(Constructor).pyMethodTable.find(row => row.key === key) ?? null;
    }

    return { rowsOf, fieldRow, fieldType, memberRows, propertyRows, methodRow };
}
