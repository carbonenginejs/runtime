// Source: resources/include/ResourceGroup.h:375
//
// NOT YET PORTED: a parameter of building a group from a directory or filter (CreateFromDirectory, CreateFromFilter), which needs a file system to walk and file hashing.
// That operation throws "is not implemented" until it is ported, so its
// parameters have nothing to carry. Port this with it.
import { meta } from "#schema";

/** Carbon's `ExportResourceSettings`; recorded, not live. */
export class ExportResourceSettings
{

}

meta.define(ExportResourceSettings, { className: "ExportResourceSettings", carbon: "ExportResourceSettings", fields: {} });
