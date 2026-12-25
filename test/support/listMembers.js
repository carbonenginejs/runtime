// Lists bound to a member for test classes declared with meta.decorateField, which has no per-instance initializer.

/**
 * Binds a list to the member that holds it: what the field decorator's initializer does. `type.list`'s initializer
 * calls `BlueList.SetMember` with the class that declares the field and the field's key, and the list then takes its
 * item type, class name and flags from that member's row. A test class declared with `meta.decorateField` has no such
 * initializer, so its constructor makes this call.
 *
 * @param {import("../../npm/dist/blue/index.js").BlueList} list The member's list.
 * @param {Function} declaringClass The class that declares the member.
 * @param {string} key The member's key.
 * @returns {void}
 */
export function bindListMember(list, declaringClass, key)
{
  list.SetMember(declaringClass, key);
}

/**
 * Makes `boundList(ItemType)`: a new BlueList bound to the `items` member of a holder class declared once per item
 * type, for a test that needs a list of a type outside a class of its own. The holder is declared with the test's own
 * copy of the library, so the list and the test share one class registry.
 *
 * @param {{ IRoot: Function, BlueList: Function, ClassInfo: Function, meta: object, type: object, be: object }} library
 *   The test's library exports.
 * @returns {(ItemType: Function) => import("../../npm/dist/blue/index.js").BlueList} The list maker.
 */
export function listHolders({ IRoot, BlueList, ClassInfo, meta, type, be })
{
  const holders = new Map();

  return function boundList(ItemType)
  {
    let Holder = holders.get(ItemType);
    if (!Holder)
    {
      const itemName = ClassInfo.findNearest(ItemType).classId;

      Holder = class extends IRoot {};
      meta.decorateField(Holder, "items", type.list(itemName));
      be.define({ name: `TestListHolder.${itemName}`, inherit: [ IRoot ], members: [] })(Holder);
      holders.set(ItemType, Holder);
    }

    const list = new BlueList();
    bindListMember(list, Holder, "items");
    return list;
  };
}
