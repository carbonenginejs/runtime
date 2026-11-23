// The interfaces a class's exposure maps, read from its record: the names QueryThisInterface reads
// (`compiled.interfaces`: the class's MAP_INTERFACE table, then each table along its EXPOSURE_CHAINTO chain), each as
// the class defined under that name. It imports nothing, so a test may bind it to the runtime copy it loads.

/**
 * The reader of one runtime copy's records.
 *
 * @param {Function} Graph That copy's CjsGraph.
 * @param {Function} Info That copy's ClassInfo.
 * @returns {(Constructor: Function) => Set<Function>} The classes a class maps, in table order; empty for a class
 *   with no record in its ancestry.
 */
export function exposedInterfacesOf(Graph, Info)
{
  return Constructor =>
  {
    const classes = new Set();
    for (const name of Graph._findTypeInfo(Constructor)?.compiled.interfaces ?? []) classes.add(Info.getData(name).ctor);
    return classes;
  };
}
