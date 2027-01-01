# References

Published works this package's code draws on, credited by author, year and title. An entry names a code location
only where that is provable: for our own code, where we followed the work; for Carbon's or a third party's code, only
where that code's own source cites the work. A named site carries a JSDoc `@see` line for its entry. Code licences
are in `THIRD-PARTY-NOTICES.md`.

## Methods

**Akenine-Möller 2001.** Tomas Akenine-Möller, "Fast 3D Triangle-Box Overlap Testing", *Journal of Graphics Tools*
6(1):29-33, 2001. doi:10.1080/10867651.2001.10487535

**Box and Muller 1958.** G. E. P. Box, Mervin E. Muller, "A Note on the Generation of Random Normal Deviates", *The
Annals of Mathematical Statistics* 29(2):610-611, 1958. doi:10.1214/aoms/1177706645
- `src/global/math/random.js`, `random.triFloatRandomGauss`, with Carbon's 0.75 exponent.

**Capens.** Nicolas Capens, "Smallest Enclosing Spheres", flipcode.
https://www.flipcode.com/archives/Smallest_Enclosing_Spheres.shtml
- `src/global/math/sph3.js`, `sph3.fromPointsCarbon`, as Carbon's `BoundingSphereFromPoints` cites it.

**d'Eon and Luebke 2007.** Eugene d'Eon, David Luebke, "Advanced Techniques for Realistic Real-Time Skin Rendering",
*GPU Gems 3*, chapter 14, Addison-Wesley, 2007.
- `src/trinity/core/Tr2SSSSS.js`, `_profile`: the profile's variances, 0.0484 to 7.41.

**Fischer, Gärtner and Kutz.** Kaspar Fischer, Bernd Gärtner, Martin Kutz, "Fast Smallest-Enclosing-Ball Computation
in High Dimensions". http://hbf.github.io/miniball/seb.pdf
- `src/global/math/sph3.js`, `sph3.fromPointsCarbon`, as Carbon's `BoundingSphereFromPoints` cites it.

**Gribb and Hartmann 2001.** Gil Gribb, Klaus Hartmann, "Fast Extraction of Viewing Frustum Planes from the
World-View-Projection Matrix", 2001.

**Jimenez et al. 2015.** Jorge Jimenez et al., "Separable Subsurface Scattering", *Computer Graphics Forum*
34(6):188-197, 2015. doi:10.1111/cgf.12529

**Lengyel 2001.** Eric Lengyel, "Computing Tangent Space Basis Vectors for an Arbitrary Mesh", Terathon Software,
2001, revised 2004. https://terathon.com/blog/tangent-space.html
- `src/global/math/mesh.js`, `generateTangents`, and its callers `src/global/math/tangent.js`,
  `src/global/math/vertex.js`. Carbon's own tangents use MikkTSpace.

**Matsumoto and Nishimura 1998.** Makoto Matsumoto, Takuji Nishimura, "Mersenne Twister: A 623-Dimensionally
Equidistributed Uniform Pseudo-Random Number Generator", *ACM Transactions on Modeling and Computer Simulation*
8(1):3-30, 1998. doi:10.1145/272991.272995
- `src/global/math/random.js`, `random.mt19937`, for Carbon's `std::mt19937`.

**Möller and Trumbore 1997.** Tomas Möller, Ben Trumbore, "Fast, Minimum Storage Ray-Triangle Intersection", *Journal
of Graphics Tools* 2(1):21-28, 1997. doi:10.1080/10867651.1997.10487468

**Noll et al. 2026.** Landon Curt Noll, Kiem-Phong Vo, Donald Eastlake 3rd, Tony Hansen, "The FNV Non-Cryptographic
Hash Algorithm", RFC 9923, February 2026. https://www.rfc-editor.org/info/rfc9923. The algorithm is Glenn Fowler's,
Landon Curt Noll's and Kiem-Phong Vo's.
- `src/global/utils/hash.js`, as Carbon's `CcpHashFNV1`.

**Perlin 1985.** Ken Perlin, "An Image Synthesizer", *SIGGRAPH '85*, Computer Graphics 19(3):287-296, 1985.
doi:10.1145/325165.325247

**Press et al. 1992.** William H. Press, Saul A. Teukolsky, William T. Vetterling, Brian P. Flannery, *Numerical
Recipes in C*, 2nd ed., Cambridge University Press, 1992, §7.1 (the constants 714025, 4096 and 150889).

**Sloan 2008.** Peter-Pike Sloan, "Stupid Spherical Harmonics (SH) Tricks", *Game Developers Conference*, 2008.
https://www.ppsloan.org/publications/StupidSH36.pdf

**Welzl 1991.** Emo Welzl, "Smallest enclosing disks (balls and ellipsoids)", *New Results and New Trends in Computer
Science*, LNCS 555:359-370, 1991. doi:10.1007/BFb0038202
