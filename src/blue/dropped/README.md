# Dropped Blue identities

This directory is an intentional quarantine, not an implementation backlog. Nothing here is imported by maintained code, exported from a package entry, or registered at runtime. Source walkers and builds exclude directories named `dropped`.

`BlueDict` and `IBlueDict` have been revived into `src/blue/exposure` as live deprecated native dictionary types. Their former quarantine disposition is superseded; their live-deprecation records are in `src/blue/toDeprecate`. The four material classes that hold `BlueDict` members are maintained in `src/character/trinity/resources`.

Existing dropped BlueList records retain their individual dispositions in their source headers; the dictionary revival does not change them.
