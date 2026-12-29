# Third-Party Notices

## gl-matrix

This package depends on `gl-matrix` and extends its vector, quaternion, and
matrix containers with CarbonEngineJS helpers.

- Project: <https://github.com/toji/gl-matrix>
- License: MIT

## DirectXMath decomposition

`src/global/math/mat4.js` adapts `XMMatrixDecompose` and its scalar quaternion
extraction from DirectXMath for `decomposeDirectX`.

- Project: <https://github.com/microsoft/DirectXMath>
- Copyright (c) Microsoft Corporation.
- License: MIT; terms reproduced below

## Format dependencies and retained notices

The formats, codecs, ImageIO and shader compiler are `@carbonenginejs/resources`, a peer dependency that carries
its own notices. Blue's YAML reader and writer depend on `yaml` (MIT), and the built package carries its licence
file beside the files it uses. The notices of the Black and Red readers, including the black-reader-js reference
notice, are retained under `format-notices/`.

## ccpwgl math extraction

Most container modules in `src/global/math` were extracted from ccpwgl's
`src/global/math` library and converted to standalone ESM with package-local
imports. The code remains MIT-licensed under the CarbonEngineJS/ccpwgl project
license.

- Project: <https://github.com/cppctamber/ccpwgl2>
- Copyright: 2020 ccpgames rawrafox cppctamber
- License: MIT; terms reproduced below

## ccpwgl historical Incarna curve adaptations

The historical compatibility classes `Tr2ColorCurve`, `Tr2ColorKey`,
`Tr2ScalarCurve`, and `Tr2ScalarKey` under `archive/character-creator/src/incarna/curves` are
compact adaptations of CCPWGL curve implementations. They are retained as
reference only and excluded from the npm package.

- Project: <https://github.com/cppctamber/ccpwgl2>
- Copyright: 2020 ccpgames rawrafox cppctamber
- License: MIT; terms reproduced below

## Three.js-derived math helpers

Math helpers in the extracted ccpwgl tree retain source comments
attributing conversions to Three.js authors.

- Project: <https://github.com/mrdoob/three.js>
- Copyright: 2010-2026 three.js authors
- License: MIT; terms reproduced below

## CarbonEngine mesh tangent packing

`src/global/math/tangent.js` ports Carbon's quaternion `PackedTangent` codecs
(`packTangentsQuaternionCarbon`, `unpackTangentsQuaternionCarbon`) from
`src/cmf/tangents.cpp` in CarbonEngine's `mesh` repository. Its angle-based
`PackedTangentLegacy` decode and older encoder were written earlier from observed
behaviour; they decode to the same results as Carbon's.

- Project: <https://github.com/carbonengine/mesh>
- Copyright (c) 2026 Fenris Creations
- License: MIT

```text
MIT License

Copyright (c) 2026 Fenris Creations

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Small MIT helpers

- `src/global/math/mat4.js` `projectVec3` adapts
  [hughsk/from-3d-to-2d](https://github.com/hughsk/from-3d-to-2d) `index.js`. Its
  `LICENSE.md` names no copyright holder: "This software is released under the
  MIT license".
- `src/global/utils/is.js` `isDescriptor` follows
  [jayphelps/core-decorators](https://github.com/jayphelps/core-decorators).
  Copyright (c) 2015-2018 Jay Phelps.
- License: MIT; terms reproduced below

## MIT terms for ccpwgl, Three.js and DirectXMath material

The same terms cover the small MIT helpers above.

Permission is hereby granted, free of charge, to any person obtaining a copy of
this software and associated documentation files (the "Software"), to deal in
the Software without restriction, including without limitation the rights to
use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
the Software, and to permit persons to whom the Software is furnished to do so,
subject to the following conditions:

The above copyright notices and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.


## Separable SSS

Uses Separable SSS. Copyright (C) 2012 by Jorge Jimenez and Diego Gutierrez.

Source: https://github.com/iryoku/separable-sss (`SeparableSSS.h`)

Copyright (C) 2012 Jorge Jimenez (jorge@iryoku.com)
Copyright (C) 2012 Diego Gutierrez (diegog@unizar.es)
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

   1. Redistributions of source code must retain the above copyright notice,
      this list of conditions and the following disclaimer.

   2. Redistributions in binary form must reproduce the following disclaimer
      in the documentation and/or other materials provided with the
      distribution:

      "Uses Separable SSS. Copyright (C) 2012 by Jorge Jimenez and Diego
       Gutierrez."

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS ``AS
IS'' AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO,
THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR
PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL COPYRIGHT HOLDERS OR CONTRIBUTORS
BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR
CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF
SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS
INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN
CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE)
ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE
POSSIBILITY OF SUCH DAMAGE.

The views and conclusions contained in the software and documentation are
those of the authors and should not be interpreted as representing official
policies, either expressed or implied, of the copyright holders.

## AMD FidelityFX CAS

`Tr2PostProcessRenderer.casSetup` (`src/trinity/postProcess/Tr2PostProcessRenderer.js`) ports `CasSetup` from AMD
FidelityFX Contrast Adaptive Sharpening 1.0 (`ffx_cas.h`), a third-party dependency of Carbon.

- Project: <https://github.com/GPUOpen-Effects/FidelityFX-CAS>
- Copyright (c) 2020 Advanced Micro Devices, Inc.
- License: MIT

## libyaml

The double-quoted scalar text in `src/blue/formats/yaml/YamlWriter.js` follows libyaml's
`yaml_emitter_write_double_quoted_scalar` (libyaml 0.2.5, `src/emitter.c`), as Carbon's emitter writes it.

- Project: <https://github.com/yaml/libyaml>
- Copyright (c) 2017-2020 Ingy döt Net; Copyright (c) 2006-2016 Kirill Simonov
- License: MIT

## AMD FidelityFX CACAO

`src/trinity/postProcess/FfxCacao.js`, `FFX_CACAO_Settings.js`, `FFX_CACAO_BufferSizeInfo.js` and
`FFX_CACAO_Constants.js` port the host code of AMD FidelityFX Combined Adaptive Compute Ambient Occlusion (CACAO)
1.2: `ffx_cacao.h`, `ffx_cacao_defines.h`, `ffx_cacao.cpp` and the presets of its sample's `Common.h`.
CarbonEngine builds that code into its CACAO pass, `Tr2SSAO`'s `PerformPass`, which
`src/trinity/postProcess/Tr2SSAO.js` ports.

- Project: <https://github.com/GPUOpen-Effects/FidelityFX-CACAO>, tag v1.2, commit
  0ddca95e6714727a252ead345591ca8f2598f261
- Copyright (c) 2020-2021 Advanced Micro Devices, Inc.; the three source files also carry Intel's 2016 copyright
  and notice, below
- License: MIT

```text
Copyright (c) 2020-2021 Advanced Micro Devices, Inc. All rights reserved.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.  IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

```text
Copyright (c) 2016, Intel Corporation
Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
documentation files (the "Software"), to deal in the Software without restriction, including without limitation
the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to
permit persons to whom the Software is furnished to do so, subject to the following conditions:
The above copyright notice and this permission notice shall be included in all copies or substantial portions of
the Software.
THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO
THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT,
TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
