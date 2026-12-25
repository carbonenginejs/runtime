# References

Published methods this package's code follows. Each site names its entry with a JSDoc `@see` line (author, year and
title). "Likely" marks code whose method matches the work where the code does not record its origin; "by way of
Carbon" marks code ported from CarbonEngine, which follows the work. Code licences are in `THIRD-PARTY-NOTICES.md`.
A patent line records a web search of Google Patents and other sources by title and authors on its date: a search,
not a clearance.

## Methods

**Akenine-Möller 2001.** Tomas Akenine-Möller, "Fast 3D Triangle-Box Overlap Testing", *Journal of Graphics Tools*
6(1):29-33, 2001. doi:10.1080/10867651.2001.10487535
Patent: none found (searched 2026-12-25).
- `src/global/math/tri3.js`, `tri3.intersectsOrientedBoxCarbon`, by way of Carbon: the edge-axis vertex pairs are
  the paper's.

**Bayer 1973.** Bryce E. Bayer, "An Optimum Method for Two-Level Rendition of Continuous-Tone Pictures", *IEEE
International Conference on Communications*, 1973.
Patent: none found (searched 2026-12-25).
- `src/resource/shader/compiler/shaders/custom/interior/AvatarHairDetailedSpace.fxh`, the hair shadow dither.

**Box and Muller 1958.** G. E. P. Box, Mervin E. Muller, "A Note on the Generation of Random Normal Deviates", *The
Annals of Mathematical Statistics* 29(2):610-611, 1958. doi:10.1214/aoms/1177706645
Patent: none found (searched 2026-12-25).
- `src/global/math/random.js`, `random.triFloatRandomGauss`, by way of Carbon, with Carbon's 0.75 exponent.

**Braun et al. 2013.** Matthias Braun, Sebastian Buchwald, Sebastian Hack, Roland Leißa, Christoph Mallon, Andreas
Zwinkau, "Simple and Efficient Construction of Static Single Assignment Form", *Compiler Construction (CC 2013)*, LNCS
7791:102-122, 2013. doi:10.1007/978-3-642-37051-9_6
Patent: none found (searched 2026-12-25).
- `src/resource/formats/webgpu/core/ir/resolveRegisterFlow.js`, `resolveRegisterFlow`. Likely: merges are looked up
  through predecessors on demand, and trivial merges are removed.

**Brown 2006.** Simon Brown, libsquish, the DXT compression library and its cluster fit, 2006.
https://sourceforge.net/projects/libsquish/
Patent: none found on cluster fit (searched 2026-12-25); the DXT format's S3TC patents, US5956431 and
US6775417, expired 2017-10-02 and 2018-03-16.
- `src/resource/codecs/bcn/core/libsquish.js`, `clusterFit`.

**d'Eon and Luebke 2007.** Eugene d'Eon, David Luebke, "Advanced Techniques for Realistic Real-Time Skin Rendering",
*GPU Gems 3*, chapter 14, Addison-Wesley, 2007.
- `src/trinity/core/Tr2SSSSS.js`, `_profile`, by way of Carbon: the profile's variances, 0.0484 to 7.41.

**Duhamel et al. 1991.** P. Duhamel, Y. Mahieux, J. P. Petit, "A Fast Algorithm for the Implementation of Filter Banks
Based on 'Time Domain Aliasing Cancellation'", *ICASSP 1991*, vol. 3:2209-2212, 1991.
Patent: none found in force (searched 2026-12-25); Duhamel's US4831574, granted 1989, has expired.
- `src/resource/formats/ogg/core/imdct.js`, `imdct`. Likely: an inverse MDCT computed through a quarter-size FFT.

**Gribb and Hartmann 2001.** Gil Gribb, Klaus Hartmann, "Fast Extraction of Viewing Frustum Planes from the
World-View-Projection Matrix", 2001.
Patent: none found (searched 2026-12-25).
- `src/trinity/core/view/TriFrustum.js`, `ExtractFrustum`, by way of Carbon.

**Jimenez et al. 2015.** Jorge Jimenez et al., "Separable Subsurface Scattering", *Computer Graphics Forum*
34(6):188-197, 2015. doi:10.1111/cgf.12529
Patent: none found (searched 2026-12-25).
- `src/trinity/core/Tr2SSSSS.js`, `UpdateSubSurfaceFrontScatterData`, by way of Carbon: the separable kernel.

**Kajiya and Kay 1989.** James T. Kajiya, Timothy L. Kay, "Rendering Fur with Three Dimensional Textures", *SIGGRAPH
'89*, Computer Graphics 23(3):271-280, 1989. doi:10.1145/74334.74361
Patent: none found (searched 2026-12-25).
- `src/resource/shader/compiler/shaders/custom/interior/AvatarHairResponse.fxh`, the hair response. Likely.

**Lengyel 2001.** Eric Lengyel, "Computing Tangent Space Basis Vectors for an Arbitrary Mesh", Terathon Software,
2001, revised 2004. https://terathon.com/blog/tangent-space.html
Patent: none found (searched 2026-12-25).
- `src/global/math/mesh.js`, `generateTangents`, and its callers `src/global/math/tangent.js`,
  `src/global/math/vertex.js` and the fbx, gltf, gr2 and obj readers. Carbon's own tangents use MikkTSpace.

**Matsumoto and Nishimura 1998.** Makoto Matsumoto, Takuji Nishimura, "Mersenne Twister: A 623-Dimensionally
Equidistributed Uniform Pseudo-Random Number Generator", *ACM Transactions on Modeling and Computer Simulation*
8(1):3-30, 1998. doi:10.1145/272991.272995
Patent: none found (searched 2026-12-25).
- `src/global/math/random.js`, `random.mt19937`, for Carbon's `std::mt19937`.

**Möller and Trumbore 1997.** Tomas Möller, Ben Trumbore, "Fast, Minimum Storage Ray-Triangle Intersection", *Journal
of Graphics Tools* 2(1):21-28, 1997. doi:10.1080/10867651.1997.10487468
Patent: none found (searched 2026-12-25).
- `src/trinity/utilities/geometryUtils.js`, `IntersectTriXM`, and its use in
  `src/trinity/utilities/BoundingVolumeHierarchy.js`, by way of Carbon.

**Noll et al. 2026.** Landon Curt Noll, Kiem-Phong Vo, Donald Eastlake 3rd, Tony Hansen, "The FNV Non-Cryptographic
Hash Algorithm", RFC 9923, February 2026. https://www.rfc-editor.org/info/rfc9923. The algorithm is Glenn Fowler's,
Landon Curt Noll's and Kiem-Phong Vo's.
Patent: none found (searched 2026-12-25); its authors state they took none.
- `src/global/utils/hash.js`, by way of Carbon's `CcpHashFNV1`.

**Perlin 1985.** Ken Perlin, "An Image Synthesizer", *SIGGRAPH '85*, Computer Graphics 19(3):287-296, 1985.
doi:10.1145/325165.325247
Patent: none found on this noise (searched 2026-12-25); Perlin's later simplex-noise patent, US6867776,
expired 2022-01-08.
- `src/global/math/noise.js`: `noise.createPerlinNoise1D`, by way of Carbon; `noise.perlin1`, Perlin's reference
  `noise1` with its tables and offset; `noise.turbulence`, by way of Carbon, likely.

**Press et al. 1992.** William H. Press, Saul A. Teukolsky, William T. Vetterling, Brian P. Flannery, *Numerical
Recipes in C*, 2nd ed., Cambridge University Press, 1992, §7.1 (the constants 714025, 4096 and 150889).
Patent: none found (searched 2026-12-25).
- `src/global/math/random.js`, the TriRand linear congruential generator, by way of Carbon. Likely.

**Scheuermann 2004.** Thorsten Scheuermann, "Practical Real-Time Hair Rendering and Shading", *SIGGRAPH 2004 Sketches*,
2004. https://history.siggraph.org/?p=92998
Patent: none found (searched 2026-12-25).
- `src/resource/shader/compiler/shaders/custom/interior/AvatarHairResponse.fxh`, the hair response. Likely.

**Sloan 2008.** Peter-Pike Sloan, "Stupid Spherical Harmonics (SH) Tricks", *Game Developers Conference*, 2008.
https://www.ppsloan.org/publications/StupidSH36.pdf
Patent: none found (searched 2026-12-25).
- `src/trinity/core/lighting/Tr2ShLightingManager.js`, `_EvalSphericalLightL1` and the packing constants, by way of
  Carbon. Likely.

**Welch 1984.** Terry A. Welch, "A Technique for High-Performance Data Compression", *IEEE Computer* 17(6):8-19, 1984.
doi:10.1109/MC.1984.1659158
Patent: US4558302 (Unisys), expired 2003-06-20; its counterparts elsewhere expired by 2004-07-07.
- `src/resource/formats/gif/core/helpers.js`, `decodeLzw`, as the GIF89a specification uses it.

**Welzl 1991.** Emo Welzl, "Smallest enclosing disks (balls and ellipsoids)", *New Results and New Trends in Computer
Science*, LNCS 555:359-370, 1991. doi:10.1007/BFb0038202
Patent: none found (searched 2026-12-25).
- `src/global/math/sph3.js`, `sph3.fromPointsCarbon`, by way of Carbon.

## Cited in Carbon's shader headers

`src/resource/shader/compiler/shaders/carbon/include/Carbon/` holds Carbon's headers, copied unmodified; their own
comments cite these. A patent search for each found none (searched 2026-12-25).
- Nathan Reed, "Quick And Easy GPU Random Numbers In D3D11", 2013.
  https://www.reedbeta.com/blog/quick-and-easy-gpu-random-numbers-in-d3d11/ (`RandomXOrShift.fxh`)
- George Marsaglia, "Xorshift RNGs", *Journal of Statistical Software* 8(14), 2003. doi:10.18637/jss.v008.i14
  (`RandomXOrShift.fxh`)
- Dave Hoskins, "Hash without Sine", Shadertoy. https://www.shadertoy.com/view/4djSRW
  (`SpaceScene/DynamicLighting.fxh`)
- "Intersection of a ray and a cone", lousodrome.net, 2017.
  http://lousodrome.net/blog/light/2017/01/03/intersection-of-a-ray-and-a-cone/ (`Intersections.fxh`)
- Helmut Vogel, "A better way to construct the sunflower head", *Mathematical Biosciences* 44(3-4):179-189, 1979.
  doi:10.1016/0025-5564(79)90080-4. The golden-angle spiral in `SpaceScene/DynamicLighting.fxh`, which Carbon does not
  cite.
