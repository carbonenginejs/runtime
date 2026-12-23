// Source: blue/include/IBlueResMan.h:39-44
//
// The factory behind a `dynamic:/<name>/<query>` path. The manager knows
// nothing about what it builds: the thing that knows registers itself, as
// Carbon's procedural textures do from their own files -
// `BeResMan->RegisterResourceConstructor( L"gradient_1d", this )`
// (`Resources/Procedural/GradientTexture.cpp:35`) and `L"color"`
// (`SolidColorTexture.cpp:21`).
//
// Declared beside IBlueResMan in Carbon's one header; here it takes its own
// file, because a class is found by its own name.
import { meta } from "#schema";

/**
 * `IBlueDynamicResourceConstructor` - builds a resource for a `dynamic:/<name>` path.
 *
 * @carbon
 */
export class IBlueDynamicResourceConstructor
{
  /**
   * `GetResource` - construct the resource this query describes.
   *
   * @abstract
   * @param {string} _query The part of the path after `dynamic:/<name>/`; empty when there is none.
   * @carbon
   */
  GetResource(_query) {}

  /**
   * Whether the resource this constructor builds may stay in the cache once
   * nothing holds it.
   *
   * Not Carbon: Carbon inserts every dynamic resource with
   * `CACHING_NOT_ALLOWED` (`BlueResMan.cpp:243`) because it rebuilds from local
   * disk. We pay a network fetch and a decode, so each constructor says what its
   * resource costs to rebuild. The default is Carbon's.
   *
   * @returns {boolean} True to keep the resource cached after release.
   */
  IsCacheable() {
    return false;
  }
}

meta.decorateMethod(IBlueDynamicResourceConstructor, "GetResource", meta.abstract);
meta.interface("IBlueDynamicResourceConstructor")(IBlueDynamicResourceConstructor);
