// Source: resources/include/ResourceGroup.h:347
//
// NOT YET PORTED: a parameter of CreateFromFilter, which needs ResourceFilter.
// That operation throws "is not implemented" until it is ported, so its
// parameters have nothing to carry. Port this with it.
import { meta } from "#schema";

/** Carbon's `Filter`; recorded, not live. */
export class Filter
{

}

meta.define(Filter, { className: "Filter", carbon: "Filter", fields: {} });
