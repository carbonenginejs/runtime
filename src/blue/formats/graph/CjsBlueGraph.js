// Compatibility entry points; normal declarations publish their graph rows at define time.
import { CjsGraph } from "../../../global/graph/CjsGraph.js";
import { defineGraphClass } from "../../schema/compileClassInfo.js";
import { getClassRegistrations } from "../../exposure/classes/registry.js";
import { BeObjectMetadata } from "../../services/BlueObjectMetadata.js";

/** Compatibility metadata setup and explicit graph publication for existing callers. @cjs */
export class CjsBlueGraph
{
  /** Installs the existing Blue metadata store. @returns {void} */
  static register()
  {
    CjsGraph.setMetadataStore(BeObjectMetadata);
  }

  /**
   * Republishes a graph view without rebuilding Blue tables or reader caches.
   * @param {Function} ctor The class.
   * @param {string} name Its explicit graph name.
   * @returns {object} The shared class record.
   */
  static define(ctor, name)
  {
    return defineGraphClass(ctor, name);
  }

  /** Stable class identity. */
  static className = "CjsBlueGraph";
}

// Preserve the existing first-name bootstrap for manual registrations that preceded this module.
// Never overwrite a standalone graph definition. Normal sealed declarations are already published.
for (const { name, type } of getClassRegistrations())
{
  if (!CjsGraph.isDefined(type)) CjsBlueGraph.define(type, name);
}
