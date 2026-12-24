# Enum definitions and Blue

The dependency-free enum registry is shared by Blue, schema and the `type`
vocabulary (blue/exposure/type.js), so it sits below all three.
Importers reach it through the `#enums/*` alias. A
constant definition calls `blueEnums.Create` at its definition site; higher
layers reach the same registry through `blue.enums`. Constant modules import
this leaf directly because importing the Blue holder would cycle through schema
and service setup.
A parent barrel's body runs after its static imports, so a definition module
registers its own enums and never relies on a barrel.

`Create` validates the values and chooser metadata, freezes the supplied flat object
and records its identity in the registry, which maps the object to its name
(`GetEnumName`); the object gains no property. `Register` and `Set` retain checked
registration of existing objects, including older frozen definitions. A conflicting
name, object or metadata record fails without replacing the existing enum. `Get`
returns the registered object. The compatibility spellings remain available while
their callers migrate.

Schema recognizes an enum by asking this registry for its name, so only an object
this registry recorded is recognized; integer field storage and JSON output do not
change. Chooser labels and order remain separate from constant identifiers: aliases,
omitted sentinels and repeated native chooser entries are preserved by value-name and
bitmask lookup.

The npm side-effect list retains defining modules and their public constant
barrels. Bundle regressions observe the registry leaf independently of Blue so
Blue's imports cannot hide a missing bare-import registration.

For class-owned enums, the class static holds the literal and the same module
calls Create after the class declaration. This keeps chooser expressions that
refer to class statics out of the initializer's temporal dead zone. Shared family
enums register in their defining module; consuming class statics remain aliases.
Create freezes the literal itself.

The legacy generated Trinity enum modules use
`scripts/trinity/refresh-enum-registrations.mjs --check` (`--write` to install the
verified refresh). `--schema-root` chooses the schema catalog and `--tools-root`
chooses the tools-core checkout; the defaults use the sibling checkout and its
staged schema. `enum-registration-inputs.json` contains exact source-qualified
export selectors and chooser member references, never another enum value table.
Every module validates before writes begin. An ambiguous catalog identity, changed
value, missing registration or unexpected code fails.

These modules retain owned legacy exports used by consumers, so ordinary
`--emit-enums` is not their copy-in route: its ownership filter correctly excludes
those entries. The guarded refresh preserves all existing exports, emits Create
at each selected definition, and retains unregistered vocabularies as frozen
objects. Consumer-side registration blocks are unnecessary.
