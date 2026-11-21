# Runtime character usage

Status: Evolving
Reviewed: 2026-11-22
Scope: `@carbonenginejs/runtime/character`
Audience: Runtime and application integrators
Summary: Builds a character with the avatar, from catalogue data read through Blue's resMan.

The character is the avatar in `src/character/avatar/`: `CjsAvatar`, `CjsAvatarController`, `CjsAvatarFactory` and
its catalogue, `CjsAvatarDataMgr` in `avatar/data/`. It is built from catalogue data the way the SOF builds ships.
The old character library, paper doll, compositor and part builder are gone; `CjsLibrary` installs no character
library.

## Build a character

`CjsLibrary`'s startup registers the avatar's recipe reader on the installed resMan. A host then hands the catalogue
its data, the factory its catalogue, and the controller its factory:

```js
const mgr = new CjsAvatarDataMgr();
mgr.SetData(CjsAvatarDataMgr.shippedData());
const factory = new CjsAvatarFactory();
factory.SetDataMgr(mgr);
const controller = new CjsAvatarController();
controller.SetFactory(factory);

const avatar = await controller.LoadDefault("female");    // or controller.Load(path, sex)
```

The catalogue reads part records through Blue's paths and resMan when they are first needed. Edits go through the
controller; the JSDoc of `CjsAvatarController` lists its doors.

## Records

A reader reads a file and creates its record class; there is no second, raw-shape record. The indexing is generic data
(the generic's `source*` members, shipped in `avatar/data/defaults/generic.js`), which `CjsCharacterLibraryConfiguration`
reads: its `kinds` name each kind's class and file shape, and its `sourceLists` translate a file's tuples into named
fields (a palette's `colors` into `color1`–`color3`). A `.type` reads into `CjsCharacterType.partPath`, `variation`,
`colorVariant`, `bloodlineIDs`; a camera or post is read in either of its two layouts, kept in `_pdpType`.

Each record carries `_pdpID`, its opaque ID (today its path; never parse it), and `_pdpType`, the file shape its
reader read (`CjsCharacterPdpType`). Every answer is the caller's own copy.

Recipes (`.prs`) are read by the avatar factory: `CjsAvatarFactory.fetchRecipe(path)` answers a fresh
`CjsCharacterRecipe` (`sex`, `modifiers`) per call, and the factory's `ReadRecipe(path)` reads it into a definition.
