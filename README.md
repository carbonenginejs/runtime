# @carbonenginejs/runtime

**Coming Soon™.** Pre-alpha, published under the `alpha` tag; the API will change without notice.

JavaScript ports of CarbonEngine, the engine behind EVE Online: the object graph, the renderer, audio and the
character layer, a port in progress. The readers for the files it uses are
[`@carbonenginejs/resources`](https://github.com/carbonenginejs/resources), which works without this package.

## Install

```sh
npm install @carbonenginejs/runtime@alpha @carbonenginejs/resources@alpha @carbonenginejs/math@alpha
```

## Formats

The format readers and writers, the codecs, ImageIO and the shader compiler are the subpaths of
`@carbonenginejs/resources`, such as `@carbonenginejs/resources/formats/gr2`. This package keeps the readers of
EVE's object files (`.black`, `.red`), which build its classes: `./blue/formats/black` in `package.json`.

## Documentation

Start with the [package documentation](docs/README.md) and the [runtime architecture](docs/architecture.md).

## EVE content and CCP's terms

**The code is MIT. EVE's content is not.** This package contains no game files;
its character catalogue ships only `res:` paths and option names. It reads the
EVE files you point it at: ships, shaders, textures, geometry, audio and static
data. Using those files is subject to CCP Games' terms: the
[EVE Online Content Creation Terms of Use](https://support.eveonline.com/hc/en-us/articles/8563917741084-EVE-Online-Content-Creation-Terms-of-Use)
(revision of 10 June 2026) for art, shaders and audio, and CCP's
[Developer License Agreement](https://developers.eveonline.com/license-agreement) and
[Third Party Policy](https://developers.eveonline.com) for static data, FSD data and the API. In short, work made from EVE content must be
non-commercial and carry CCP's disclaimer. The official page
controls, not this summary, and this is not legal advice.

EVE Online and all related assets are the property of CCP hf. They are CCP's
intellectual property, used here for a non-commercial purpose. CarbonEngineJS is not
affiliated with or endorsed by CCP Games or Fenris Creations. CCP's disclaimer, as the Content
Creation Terms require it:

> This material is used with limited permission of CCP Games. No official affiliation or endorsement by CCP Games is stated or implied.

CCP Games is now Fenris Creations. Wherever this package, its docs or
its notices say "CCP Games" or "CCP", read it as also meaning Fenris Creations.

## License

MIT, with some third-party portions under their own permissive licences. The
format readers, codecs and shader compiler, and the BSD-3-Clause, BSL-1.0, FTL,
blessing and LicenseRef-Brumme-MD5 portions among them, are in
`@carbonenginejs/resources` under that package's notices. `package.json` still
declares the expression
`MIT AND BSD-3-Clause AND BSL-1.0 AND FTL AND blessing AND LicenseRef-Brumme-MD5`,
which covered them while they were part of this package.

Each file names its origin, and the full terms are in
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) and `format-notices/`. If you
bundle this package, carry those notices with it. See [LICENSE](LICENSE) and
[NOTICE](NOTICE) for provenance and attribution.
CarbonEngineJS includes JavaScript ports and adaptations of CarbonEngine
behavior plus independently implemented interoperability code where noted. It
is not affiliated with or endorsed by Fenris Creations or CCP Games.
