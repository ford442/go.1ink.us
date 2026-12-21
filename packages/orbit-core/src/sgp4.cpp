// SGP4/SDP4, ported from the reference implementation of Vallado, Crawford,
// Hujsak and Kelso (AIAA 2006-6753; sgp4unit.cpp, 2015 revision) — see NOTICE.
//
// The structure (dpper / dscom / dsinit / dspace / initl / sgp4init / sgp4),
// variable names and order of operations are the reference's, deliberately:
// the verification output it publishes (tcppver.out) is only reproducible to
// its printed precision if the arithmetic is not "tidied". Differences from
// the reference:
//   - WGS-72 constants and the improved ('i') operation mode only. The 'a'
//     (AFSPC compatibility) branches are omitted.
//   - Inputs and outputs go through plain structs instead of 80-argument
//     calls; the reference's by-reference outputs become struct fields.
//   - No exceptions, no I/O, no allocation.
#include "sgp4.h"

#include <cmath>

namespace oc {
namespace {

constexpr double pi = 3.14159265358979323846;
constexpr double twopi = 2.0 * pi;
constexpr double x2o3 = 2.0 / 3.0;

// ---------------------------------------------------------------------------
// dpper: deep-space long-period periodic contributions to the mean elements.
// By design these are zero at epoch (init == true).
// ---------------------------------------------------------------------------
void dpper(const Satrec& s, double t, bool init, double& ep, double& inclp, double& nodep,
           double& argpp, double& mp) {
  constexpr double zns = 1.19459e-5;
  constexpr double zes = 0.01675;
  constexpr double znl = 1.5835218e-4;
  constexpr double zel = 0.05490;

  // Solar terms.
  double zm = s.zmos + zns * t;
  if (init) zm = s.zmos;
  double zf = zm + 2.0 * zes * std::sin(zm);
  double sinzf = std::sin(zf);
  double f2 = 0.5 * sinzf * sinzf - 0.25;
  double f3 = -0.5 * sinzf * std::cos(zf);
  const double ses = s.se2 * f2 + s.se3 * f3;
  const double sis = s.si2 * f2 + s.si3 * f3;
  const double sls = s.sl2 * f2 + s.sl3 * f3 + s.sl4 * sinzf;
  const double sghs = s.sgh2 * f2 + s.sgh3 * f3 + s.sgh4 * sinzf;
  const double shs = s.sh2 * f2 + s.sh3 * f3;

  // Lunar terms.
  zm = s.zmol + znl * t;
  if (init) zm = s.zmol;
  zf = zm + 2.0 * zel * std::sin(zm);
  sinzf = std::sin(zf);
  f2 = 0.5 * sinzf * sinzf - 0.25;
  f3 = -0.5 * sinzf * std::cos(zf);
  const double sel = s.ee2 * f2 + s.e3 * f3;
  const double sil = s.xi2 * f2 + s.xi3 * f3;
  const double sll = s.xl2 * f2 + s.xl3 * f3 + s.xl4 * sinzf;
  const double sghl = s.xgh2 * f2 + s.xgh3 * f3 + s.xgh4 * sinzf;
  const double shll = s.xh2 * f2 + s.xh3 * f3;

  double pe = ses + sel;
  double pinc = sis + sil;
  double pl = sls + sll;
  double pgh = sghs + sghl;
  double ph = shs + shll;

  if (!init) {
    pe = pe - s.peo;
    pinc = pinc - s.pinco;
    pl = pl - s.plo;
    pgh = pgh - s.pgho;
    ph = ph - s.pho;
    inclp = inclp + pinc;
    ep = ep + pe;
    const double sinip = std::sin(inclp);
    const double cosip = std::cos(inclp);

    // Apply periodics directly, or (below 0.2 rad inclination) with the
    // Lyddane modification. The reference's "gsfc" choice: the perturbed
    // inclination selects the branch.
    if (inclp >= 0.2) {
      ph = ph / sinip;
      pgh = pgh - cosip * ph;
      argpp = argpp + pgh;
      nodep = nodep + ph;
      mp = mp + pl;
    } else {
      const double sinop = std::sin(nodep);
      const double cosop = std::cos(nodep);
      double alfdp = sinip * sinop;
      double betdp = sinip * cosop;
      const double dalf = ph * cosop + pinc * cosip * sinop;
      const double dbet = -ph * sinop + pinc * cosip * cosop;
      alfdp = alfdp + dalf;
      betdp = betdp + dbet;
      nodep = std::fmod(nodep, twopi);
      const double xls = mp + argpp + pl + pgh + (cosip - pinc * sinip) * nodep;
      const double xnoh = nodep;
      nodep = std::atan2(alfdp, betdp);
      if (std::fabs(xnoh - nodep) > pi) {
        if (nodep < xnoh)
          nodep = nodep + twopi;
        else
          nodep = nodep - twopi;
      }
      mp = mp + pl;
      argpp = xls - mp - cosip * nodep;
    }
  }
}

// ---------------------------------------------------------------------------
// dscom: deep-space common terms for the secular and periodic routines.
// ---------------------------------------------------------------------------
struct Dscom {
  double snodm, cnodm, sinim, cosim, sinomm, cosomm, day, em, emsq, gam, rtemsq;
  double s1, s2, s3, s4, s5, s6, s7;
  double ss1, ss2, ss3, ss4, ss5, ss6, ss7;
  double sz1, sz2, sz3, sz11, sz12, sz13, sz21, sz22, sz23, sz31, sz32, sz33;
  double nm, z1, z2, z3, z11, z12, z13, z21, z22, z23, z31, z32, z33;
};

void dscom(double epoch, double ep, double argpp, double tc, double inclp, double nodep, double np,
           Satrec& s, Dscom& d) {
  constexpr double zes = 0.01675;
  constexpr double zel = 0.05490;
  constexpr double c1ss = 2.9864797e-6;
  constexpr double c1l = 4.7968065e-7;
  constexpr double zsinis = 0.39785416;
  constexpr double zcosis = 0.91744867;
  constexpr double zcosgs = 0.1945905;
  constexpr double zsings = -0.98088458;

  d.nm = np;
  d.em = ep;
  d.snodm = std::sin(nodep);
  d.cnodm = std::cos(nodep);
  d.sinomm = std::sin(argpp);
  d.cosomm = std::cos(argpp);
  d.sinim = std::sin(inclp);
  d.cosim = std::cos(inclp);
  d.emsq = d.em * d.em;
  const double betasq = 1.0 - d.emsq;
  d.rtemsq = std::sqrt(betasq);

  // Initialise the lunar/solar terms.
  s.peo = 0.0;
  s.pinco = 0.0;
  s.plo = 0.0;
  s.pgho = 0.0;
  s.pho = 0.0;
  d.day = epoch + 18261.5 + tc / 1440.0;
  const double xnodce = std::fmod(4.5236020 - 9.2422029e-4 * d.day, twopi);
  const double stem = std::sin(xnodce);
  const double ctem = std::cos(xnodce);
  const double zcosil = 0.91375164 - 0.03568096 * ctem;
  const double zsinil = std::sqrt(1.0 - zcosil * zcosil);
  const double zsinhl = 0.089683511 * stem / zsinil;
  const double zcoshl = std::sqrt(1.0 - zsinhl * zsinhl);
  d.gam = 5.8351514 + 0.0019443680 * d.day;
  double zx = 0.39785416 * stem / zsinil;
  const double zy = zcoshl * ctem + 0.91744867 * zsinhl * stem;
  zx = std::atan2(zx, zy);
  zx = d.gam + zx - xnodce;
  const double zcosgl = std::cos(zx);
  const double zsingl = std::sin(zx);

  // Solar terms first (lsflg 1), then lunar (lsflg 2).
  double zcosg = zcosgs;
  double zsing = zsings;
  double zcosi = zcosis;
  double zsini = zsinis;
  double zcosh = d.cnodm;
  double zsinh = d.snodm;
  double cc = c1ss;
  const double xnoi = 1.0 / d.nm;

  for (int lsflg = 1; lsflg <= 2; ++lsflg) {
    const double a1 = zcosg * zcosh + zsing * zcosi * zsinh;
    const double a3 = -zsing * zcosh + zcosg * zcosi * zsinh;
    const double a7 = -zcosg * zsinh + zsing * zcosi * zcosh;
    const double a8 = zsing * zsini;
    const double a9 = zsing * zsinh + zcosg * zcosi * zcosh;
    const double a10 = zcosg * zsini;
    const double a2 = d.cosim * a7 + d.sinim * a8;
    const double a4 = d.cosim * a9 + d.sinim * a10;
    const double a5 = -d.sinim * a7 + d.cosim * a8;
    const double a6 = -d.sinim * a9 + d.cosim * a10;

    const double x1 = a1 * d.cosomm + a2 * d.sinomm;
    const double x2 = a3 * d.cosomm + a4 * d.sinomm;
    const double x3 = -a1 * d.sinomm + a2 * d.cosomm;
    const double x4 = -a3 * d.sinomm + a4 * d.cosomm;
    const double x5 = a5 * d.sinomm;
    const double x6 = a6 * d.sinomm;
    const double x7 = a5 * d.cosomm;
    const double x8 = a6 * d.cosomm;

    d.z31 = 12.0 * x1 * x1 - 3.0 * x3 * x3;
    d.z32 = 24.0 * x1 * x2 - 6.0 * x3 * x4;
    d.z33 = 12.0 * x2 * x2 - 3.0 * x4 * x4;
    d.z1 = 3.0 * (a1 * a1 + a2 * a2) + d.z31 * d.emsq;
    d.z2 = 6.0 * (a1 * a3 + a2 * a4) + d.z32 * d.emsq;
    d.z3 = 3.0 * (a3 * a3 + a4 * a4) + d.z33 * d.emsq;
    d.z11 = -6.0 * a1 * a5 + d.emsq * (-24.0 * x1 * x7 - 6.0 * x3 * x5);
    d.z12 = -6.0 * (a1 * a6 + a3 * a5) +
            d.emsq * (-24.0 * (x2 * x7 + x1 * x8) - 6.0 * (x3 * x6 + x4 * x5));
    d.z13 = -6.0 * a3 * a6 + d.emsq * (-24.0 * x2 * x8 - 6.0 * x4 * x6);
    d.z21 = 6.0 * a2 * a5 + d.emsq * (24.0 * x1 * x5 - 6.0 * x3 * x7);
    d.z22 = 6.0 * (a4 * a5 + a2 * a6) +
            d.emsq * (24.0 * (x2 * x5 + x1 * x6) - 6.0 * (x4 * x7 + x3 * x8));
    d.z23 = 6.0 * a4 * a6 + d.emsq * (24.0 * x2 * x6 - 6.0 * x4 * x8);
    d.z1 = d.z1 + d.z1 + betasq * d.z31;
    d.z2 = d.z2 + d.z2 + betasq * d.z32;
    d.z3 = d.z3 + d.z3 + betasq * d.z33;
    d.s3 = cc * xnoi;
    d.s2 = -0.5 * d.s3 / d.rtemsq;
    d.s4 = d.s3 * d.rtemsq;
    d.s1 = -15.0 * d.em * d.s4;
    d.s5 = x1 * x3 + x2 * x4;
    d.s6 = x2 * x3 + x1 * x4;
    d.s7 = x2 * x4 - x1 * x3;

    if (lsflg == 1) {
      d.ss1 = d.s1;
      d.ss2 = d.s2;
      d.ss3 = d.s3;
      d.ss4 = d.s4;
      d.ss5 = d.s5;
      d.ss6 = d.s6;
      d.ss7 = d.s7;
      d.sz1 = d.z1;
      d.sz2 = d.z2;
      d.sz3 = d.z3;
      d.sz11 = d.z11;
      d.sz12 = d.z12;
      d.sz13 = d.z13;
      d.sz21 = d.z21;
      d.sz22 = d.z22;
      d.sz23 = d.z23;
      d.sz31 = d.z31;
      d.sz32 = d.z32;
      d.sz33 = d.z33;
      zcosg = zcosgl;
      zsing = zsingl;
      zcosi = zcosil;
      zsini = zsinil;
      zcosh = zcoshl * d.cnodm + zsinhl * d.snodm;
      zsinh = d.snodm * zcoshl - d.cnodm * zsinhl;
      cc = c1l;
    }
  }

  s.zmol = std::fmod(4.7199672 + 0.22997150 * d.day - d.gam, twopi);
  s.zmos = std::fmod(6.2565837 + 0.017201977 * d.day, twopi);

  // Solar terms.
  s.se2 = 2.0 * d.ss1 * d.ss6;
  s.se3 = 2.0 * d.ss1 * d.ss7;
  s.si2 = 2.0 * d.ss2 * d.sz12;
  s.si3 = 2.0 * d.ss2 * (d.sz13 - d.sz11);
  s.sl2 = -2.0 * d.ss3 * d.sz2;
  s.sl3 = -2.0 * d.ss3 * (d.sz3 - d.sz1);
  s.sl4 = -2.0 * d.ss3 * (-21.0 - 9.0 * d.emsq) * zes;
  s.sgh2 = 2.0 * d.ss4 * d.sz32;
  s.sgh3 = 2.0 * d.ss4 * (d.sz33 - d.sz31);
  s.sgh4 = -18.0 * d.ss4 * zes;
  s.sh2 = -2.0 * d.ss2 * d.sz22;
  s.sh3 = -2.0 * d.ss2 * (d.sz23 - d.sz21);

  // Lunar terms.
  s.ee2 = 2.0 * d.s1 * d.s6;
  s.e3 = 2.0 * d.s1 * d.s7;
  s.xi2 = 2.0 * d.s2 * d.z12;
  s.xi3 = 2.0 * d.s2 * (d.z13 - d.z11);
  s.xl2 = -2.0 * d.s3 * d.z2;
  s.xl3 = -2.0 * d.s3 * (d.z3 - d.z1);
  s.xl4 = -2.0 * d.s3 * (-21.0 - 9.0 * d.emsq) * zel;
  s.xgh2 = 2.0 * d.s4 * d.z32;
  s.xgh3 = 2.0 * d.s4 * (d.z33 - d.z31);
  s.xgh4 = -18.0 * d.s4 * zel;
  s.xh2 = -2.0 * d.s2 * d.z22;
  s.xh3 = -2.0 * d.s2 * (d.z23 - d.z21);
}

// Mean elements dsinit / dspace update in place.
struct MeanElements {
  double em, argpm, inclm, mm, nm, nodem;
};

// ---------------------------------------------------------------------------
// dsinit: deep-space secular rates and, for the 12 h (irez 2) and 24 h
// (irez 1) resonances, the integrator's starting coefficients.
// ---------------------------------------------------------------------------
void dsinit(const Dscom& d, double tc, double xpidot, double eccsq, Satrec& s, MeanElements& m) {
  constexpr double q22 = 1.7891679e-6;
  constexpr double q31 = 2.1460748e-6;
  constexpr double q33 = 2.2123015e-7;
  constexpr double root22 = 1.7891679e-6;
  constexpr double root44 = 7.3636953e-9;
  constexpr double root54 = 2.1765803e-9;
  constexpr double rptim = 4.37526908801129966e-3;  // 7.29211514668855e-5 rad/s
  constexpr double root32 = 3.7393792e-7;
  constexpr double root52 = 1.1428639e-7;
  constexpr double znl = 1.5835218e-4;
  constexpr double zns = 1.19459e-5;

  const double cosim = d.cosim;
  const double sinim = d.sinim;
  double emsq = d.emsq;

  // Resonance flags.
  s.irez = 0;
  if ((m.nm < 0.0052359877) && (m.nm > 0.0034906585)) s.irez = 1;
  if ((m.nm >= 8.26e-3) && (m.nm <= 9.24e-3) && (m.em >= 0.5)) s.irez = 2;

  // Solar terms.
  const double ses = d.ss1 * zns * d.ss5;
  const double sis = d.ss2 * zns * (d.sz11 + d.sz13);
  const double sls = -zns * d.ss3 * (d.sz1 + d.sz3 - 14.0 - 6.0 * emsq);
  const double sghs = d.ss4 * zns * (d.sz31 + d.sz33 - 6.0);
  double shs = -zns * d.ss2 * (d.sz21 + d.sz23);
  // Inclination below 3 degrees (or above 177): no node rate.
  if ((m.inclm < 5.2359877e-2) || (m.inclm > pi - 5.2359877e-2)) shs = 0.0;
  if (sinim != 0.0) shs = shs / sinim;
  const double sgs = sghs - cosim * shs;

  // Lunar terms.
  s.dedt = ses + d.s1 * znl * d.s5;
  s.didt = sis + d.s2 * znl * (d.z11 + d.z13);
  s.dmdt = sls - znl * d.s3 * (d.z1 + d.z3 - 14.0 - 6.0 * emsq);
  const double sghl = d.s4 * znl * (d.z31 + d.z33 - 6.0);
  double shll = -znl * d.s2 * (d.z21 + d.z23);
  if ((m.inclm < 5.2359877e-2) || (m.inclm > pi - 5.2359877e-2)) shll = 0.0;
  s.domdt = sgs + sghl;
  s.dnodt = shs;
  if (sinim != 0.0) {
    s.domdt = s.domdt - cosim / sinim * shll;
    s.dnodt = s.dnodt + shll / sinim;
  }

  // Secular effects at tc (zero at init, where these are called with t = 0).
  double dndt = 0.0;
  const double theta = std::fmod(s.gsto + tc * rptim, twopi);
  m.em = m.em + s.dedt * s.t;
  m.inclm = m.inclm + s.didt * s.t;
  m.argpm = m.argpm + s.domdt * s.t;
  m.nodem = m.nodem + s.dnodt * s.t;
  m.mm = m.mm + s.dmdt * s.t;

  if (s.irez != 0) {
    const double aonv = std::pow(m.nm / s.xke, x2o3);

    // Geopotential resonance for 12 hour orbits.
    if (s.irez == 2) {
      const double cosisq = cosim * cosim;
      const double emo = m.em;
      m.em = s.ecco;
      const double emsqo = emsq;
      emsq = eccsq;
      const double eoc = m.em * emsq;
      const double g201 = -0.306 - (m.em - 0.64) * 0.440;
      double g211, g310, g322, g410, g422, g520, g533, g521, g532;

      if (m.em <= 0.65) {
        g211 = 3.616 - 13.2470 * m.em + 16.2900 * emsq;
        g310 = -19.302 + 117.3900 * m.em - 228.4190 * emsq + 156.5910 * eoc;
        g322 = -18.9068 + 109.7927 * m.em - 214.6334 * emsq + 146.5816 * eoc;
        g410 = -41.122 + 242.6940 * m.em - 471.0940 * emsq + 313.9530 * eoc;
        g422 = -146.407 + 841.8800 * m.em - 1629.014 * emsq + 1083.4350 * eoc;
        g520 = -532.114 + 3017.977 * m.em - 5740.032 * emsq + 3708.2760 * eoc;
      } else {
        g211 = -72.099 + 331.819 * m.em - 508.738 * emsq + 266.724 * eoc;
        g310 = -346.844 + 1582.851 * m.em - 2415.925 * emsq + 1246.113 * eoc;
        g322 = -342.585 + 1554.908 * m.em - 2366.899 * emsq + 1215.972 * eoc;
        g410 = -1052.797 + 4758.686 * m.em - 7193.992 * emsq + 3651.957 * eoc;
        g422 = -3581.690 + 16178.110 * m.em - 24462.770 * emsq + 12422.520 * eoc;
        if (m.em > 0.715)
          g520 = -5149.66 + 29936.92 * m.em - 54087.36 * emsq + 31324.56 * eoc;
        else
          g520 = 1464.74 - 4664.75 * m.em + 3763.64 * emsq;
      }
      if (m.em < 0.7) {
        g533 = -919.22770 + 4988.6100 * m.em - 9064.7700 * emsq + 5542.21 * eoc;
        g521 = -822.71072 + 4568.6173 * m.em - 8491.4146 * emsq + 5337.524 * eoc;
        g532 = -853.66600 + 4690.2500 * m.em - 8624.7700 * emsq + 5341.4 * eoc;
      } else {
        g533 = -37995.780 + 161616.52 * m.em - 229838.20 * emsq + 109377.94 * eoc;
        g521 = -51752.104 + 218913.95 * m.em - 309468.16 * emsq + 146349.42 * eoc;
        g532 = -40023.880 + 170470.89 * m.em - 242699.48 * emsq + 115605.82 * eoc;
      }

      const double sini2 = sinim * sinim;
      const double f220 = 0.75 * (1.0 + 2.0 * cosim + cosisq);
      const double f221 = 1.5 * sini2;
      const double f321 = 1.875 * sinim * (1.0 - 2.0 * cosim - 3.0 * cosisq);
      const double f322 = -1.875 * sinim * (1.0 + 2.0 * cosim - 3.0 * cosisq);
      const double f441 = 35.0 * sini2 * f220;
      const double f442 = 39.3750 * sini2 * sini2;
      const double f522 =
          9.84375 * sinim *
          (sini2 * (1.0 - 2.0 * cosim - 5.0 * cosisq) + 0.33333333 * (-2.0 + 4.0 * cosim + 6.0 * cosisq));
      const double f523 = sinim * (4.92187512 * sini2 * (-2.0 - 4.0 * cosim + 10.0 * cosisq) +
                                   6.56250012 * (1.0 + 2.0 * cosim - 3.0 * cosisq));
      const double f542 =
          29.53125 * sinim * (2.0 - 8.0 * cosim + cosisq * (-12.0 + 8.0 * cosim + 10.0 * cosisq));
      const double f543 =
          29.53125 * sinim * (-2.0 - 8.0 * cosim + cosisq * (12.0 + 8.0 * cosim - 10.0 * cosisq));
      const double xno2 = m.nm * m.nm;
      const double ainv2 = aonv * aonv;
      double temp1 = 3.0 * xno2 * ainv2;
      double temp = temp1 * root22;
      s.d2201 = temp * f220 * g201;
      s.d2211 = temp * f221 * g211;
      temp1 = temp1 * aonv;
      temp = temp1 * root32;
      s.d3210 = temp * f321 * g310;
      s.d3222 = temp * f322 * g322;
      temp1 = temp1 * aonv;
      temp = 2.0 * temp1 * root44;
      s.d4410 = temp * f441 * g410;
      s.d4422 = temp * f442 * g422;
      temp1 = temp1 * aonv;
      temp = temp1 * root52;
      s.d5220 = temp * f522 * g520;
      s.d5232 = temp * f523 * g532;
      temp = 2.0 * temp1 * root54;
      s.d5421 = temp * f542 * g521;
      s.d5433 = temp * f543 * g533;
      s.xlamo = std::fmod(s.mo + s.nodeo + s.nodeo - theta - theta, twopi);
      s.xfact = s.mdot + s.dmdt + 2.0 * (s.nodedot + s.dnodt - rptim) - s.no_unkozai;
      m.em = emo;
      emsq = emsqo;
    }

    // Synchronous resonance (24 hour orbits).
    if (s.irez == 1) {
      const double g200 = 1.0 + emsq * (-2.5 + 0.8125 * emsq);
      const double g310 = 1.0 + 2.0 * emsq;
      const double g300 = 1.0 + emsq * (-6.0 + 6.60937 * emsq);
      const double f220 = 0.75 * (1.0 + cosim) * (1.0 + cosim);
      const double f311 = 0.9375 * sinim * sinim * (1.0 + 3.0 * cosim) - 0.75 * (1.0 + cosim);
      double f330 = 1.0 + cosim;
      f330 = 1.875 * f330 * f330 * f330;
      s.del1 = 3.0 * m.nm * m.nm * aonv * aonv;
      s.del2 = 2.0 * s.del1 * f220 * g200 * q22;
      s.del3 = 3.0 * s.del1 * f330 * g300 * q33 * aonv;
      s.del1 = s.del1 * f311 * g310 * q31 * aonv;
      s.xlamo = std::fmod(s.mo + s.nodeo + s.argpo - theta, twopi);
      s.xfact = s.mdot + xpidot - rptim + s.dmdt + s.domdt + s.dnodt - s.no_unkozai;
    }

    // Start the integrator at epoch.
    s.xli = s.xlamo;
    s.xni = s.no_unkozai;
    s.atime = 0.0;
    m.nm = s.no_unkozai + dndt;
  }
}

// ---------------------------------------------------------------------------
// dspace: deep-space secular effects plus the resonance integrator (720 min
// Euler-Maclaurin steps from epoch, resumed from the last call when possible).
// ---------------------------------------------------------------------------
void dspace(double t, double tc, Satrec& s, MeanElements& m, double& dndt) {
  constexpr double fasx2 = 0.13130908;
  constexpr double fasx4 = 2.8843198;
  constexpr double fasx6 = 0.37448087;
  constexpr double g22 = 5.7686396;
  constexpr double g32 = 0.95240898;
  constexpr double g44 = 1.8014998;
  constexpr double g52 = 1.0508330;
  constexpr double g54 = 4.4108898;
  constexpr double rptim = 4.37526908801129966e-3;
  constexpr double stepp = 720.0;
  constexpr double stepn = -720.0;
  constexpr double step2 = 259200.0;

  dndt = 0.0;
  const double theta = std::fmod(s.gsto + tc * rptim, twopi);
  m.em = m.em + s.dedt * t;
  m.inclm = m.inclm + s.didt * t;
  m.argpm = m.argpm + s.domdt * t;
  m.nodem = m.nodem + s.dnodt * t;
  m.mm = m.mm + s.dmdt * t;

  double ft = 0.0;
  if (s.irez != 0) {
    // Restart from epoch when the requested time is on the other side of
    // epoch from, or closer to epoch than, where the integrator stopped.
    if ((s.atime == 0.0) || (t * s.atime <= 0.0) || (std::fabs(t) < std::fabs(s.atime))) {
      s.atime = 0.0;
      s.xni = s.no_unkozai;
      s.xli = s.xlamo;
    }
    const double delt = t > 0.0 ? stepp : stepn;

    double xndt = 0.0;
    double xldot = 0.0;
    double xnddt = 0.0;
    for (;;) {
      if (s.irez != 2) {
        // Near-synchronous resonance terms.
        xndt = s.del1 * std::sin(s.xli - fasx2) + s.del2 * std::sin(2.0 * (s.xli - fasx4)) +
               s.del3 * std::sin(3.0 * (s.xli - fasx6));
        xldot = s.xni + s.xfact;
        xnddt = s.del1 * std::cos(s.xli - fasx2) + 2.0 * s.del2 * std::cos(2.0 * (s.xli - fasx4)) +
                3.0 * s.del3 * std::cos(3.0 * (s.xli - fasx6));
        xnddt = xnddt * xldot;
      } else {
        // Near-half-day resonance terms.
        const double xomi = s.argpo + s.argpdot * s.atime;
        const double x2omi = xomi + xomi;
        const double x2li = s.xli + s.xli;
        xndt = s.d2201 * std::sin(x2omi + s.xli - g22) + s.d2211 * std::sin(s.xli - g22) +
               s.d3210 * std::sin(xomi + s.xli - g32) + s.d3222 * std::sin(-xomi + s.xli - g32) +
               s.d4410 * std::sin(x2omi + x2li - g44) + s.d4422 * std::sin(x2li - g44) +
               s.d5220 * std::sin(xomi + s.xli - g52) + s.d5232 * std::sin(-xomi + s.xli - g52) +
               s.d5421 * std::sin(xomi + x2li - g54) + s.d5433 * std::sin(-xomi + x2li - g54);
        xldot = s.xni + s.xfact;
        xnddt = s.d2201 * std::cos(x2omi + s.xli - g22) + s.d2211 * std::cos(s.xli - g22) +
                s.d3210 * std::cos(xomi + s.xli - g32) + s.d3222 * std::cos(-xomi + s.xli - g32) +
                s.d5220 * std::cos(xomi + s.xli - g52) + s.d5232 * std::cos(-xomi + s.xli - g52) +
                2.0 * (s.d4410 * std::cos(x2omi + x2li - g44) + s.d4422 * std::cos(x2li - g44) +
                       s.d5421 * std::cos(xomi + x2li - g54) + s.d5433 * std::cos(-xomi + x2li - g54));
        xnddt = xnddt * xldot;
      }

      if (std::fabs(t - s.atime) >= stepp) {
        s.xli = s.xli + xldot * delt + xndt * step2;
        s.xni = s.xni + xndt * delt + xnddt * step2;
        s.atime = s.atime + delt;
      } else {
        ft = t - s.atime;
        break;
      }
    }

    m.nm = s.xni + xndt * ft + xnddt * ft * ft * 0.5;
    const double xl = s.xli + xldot * ft + xndt * ft * ft * 0.5;
    if (s.irez != 1) {
      m.mm = xl - 2.0 * m.nodem + 2.0 * theta;
      dndt = m.nm - s.no_unkozai;
    } else {
      m.mm = xl - m.nodem - m.argpm + theta;
      dndt = m.nm - s.no_unkozai;
    }
    m.nm = s.no_unkozai + dndt;
  }
}

// ---------------------------------------------------------------------------
// initl: un-Kozai the mean motion and derive the epoch quantities.
// ---------------------------------------------------------------------------
struct Initl {
  double ainv, ao, con42, cosio, cosio2, eccsq, omeosq, posq, rp, rteosq, sinio;
};

void initl(double epoch, Satrec& s, Initl& o) {
  o.eccsq = s.ecco * s.ecco;
  o.omeosq = 1.0 - o.eccsq;
  o.rteosq = std::sqrt(o.omeosq);
  o.cosio = std::cos(s.inclo);
  o.cosio2 = o.cosio * o.cosio;

  // Un-Kozai the mean motion.
  const double ak = std::pow(s.xke / s.no_kozai, x2o3);
  const double d1 = 0.75 * s.j2 * (3.0 * o.cosio2 - 1.0) / (o.rteosq * o.omeosq);
  double del = d1 / (ak * ak);
  const double adel = ak * (1.0 - del * del - del * (1.0 / 3.0 + 134.0 * del * del / 81.0));
  del = d1 / (adel * adel);
  s.no_unkozai = s.no_kozai / (1.0 + del);

  o.ao = std::pow(s.xke / s.no_unkozai, x2o3);
  o.sinio = std::sin(s.inclo);
  const double po = o.ao * o.omeosq;
  o.con42 = 1.0 - 5.0 * o.cosio2;
  s.con41 = -o.con42 - o.cosio2 - o.cosio2;
  o.ainv = 1.0 / o.ao;
  o.posq = po * po;
  o.rp = o.ao * (1.0 - s.ecco);
  s.method = 'n';

  s.gsto = gstime(epoch + 2433281.5);
}

}  // namespace

double gstime(double jdut1) {
  constexpr double deg2rad = pi / 180.0;
  const double tut1 = (jdut1 - 2451545.0) / 36525.0;
  double temp = -6.2e-6 * tut1 * tut1 * tut1 + 0.093104 * tut1 * tut1 +
                (876600.0 * 3600 + 8640184.812866) * tut1 + 67310.54841;  // seconds
  temp = std::fmod(temp * deg2rad / 240.0, twopi);  // 360/86400 = 1/240, to deg, to rad
  if (temp < 0.0) temp += twopi;
  return temp;
}

void sgp4init(double epoch, double xbstar, double xecco, double xargpo, double xinclo, double xmo,
              double xno_kozai, double xnodeo, Satrec& s) {
  constexpr double temp4 = 1.5e-12;

  s = Satrec{};
  s.method = 'n';

  s.mu = Gravity::mu;
  s.radiusearthkm = Gravity::radiusearthkm;
  s.xke = 60.0 / std::sqrt(s.radiusearthkm * s.radiusearthkm * s.radiusearthkm / s.mu);
  s.tumin = 1.0 / s.xke;
  s.j2 = Gravity::j2;
  s.j3 = Gravity::j3;
  s.j4 = Gravity::j4;
  s.j3oj2 = s.j3 / s.j2;

  s.error = 0;
  s.bstar = xbstar;
  s.ecco = xecco;
  s.argpo = xargpo;
  s.inclo = xinclo;
  s.mo = xmo;
  s.no_kozai = xno_kozai;
  s.nodeo = xnodeo;

  // Earth radii.
  const double ss = 78.0 / s.radiusearthkm + 1.0;
  const double qzms2ttemp = (120.0 - 78.0) / s.radiusearthkm;
  const double qzms2t = qzms2ttemp * qzms2ttemp * qzms2ttemp * qzms2ttemp;

  s.t = 0.0;

  Initl o{};
  initl(epoch, s, o);

  if ((o.omeosq >= 0.0) || (s.no_unkozai >= 0.0)) {
    s.isimp = 0;
    if (o.rp < (220.0 / s.radiusearthkm + 1.0)) s.isimp = 1;
    double sfour = ss;
    double qzms24 = qzms2t;
    const double perige = (o.rp - 1.0) * s.radiusearthkm;

    // For perigees below 156 km, adjust s and qoms2t.
    if (perige < 156.0) {
      sfour = perige - 78.0;
      if (perige < 98.0) sfour = 20.0;
      const double qzms24temp = (120.0 - sfour) / s.radiusearthkm;
      qzms24 = qzms24temp * qzms24temp * qzms24temp * qzms24temp;
      sfour = sfour / s.radiusearthkm + 1.0;
    }
    const double pinvsq = 1.0 / o.posq;

    const double tsi = 1.0 / (o.ao - sfour);
    s.eta = o.ao * s.ecco * tsi;
    const double etasq = s.eta * s.eta;
    const double eeta = s.ecco * s.eta;
    const double psisq = std::fabs(1.0 - etasq);
    const double coef = qzms24 * std::pow(tsi, 4.0);
    const double coef1 = coef / std::pow(psisq, 3.5);
    const double cc2 =
        coef1 * s.no_unkozai *
        (o.ao * (1.0 + 1.5 * etasq + eeta * (4.0 + etasq)) +
         0.375 * s.j2 * tsi / psisq * s.con41 * (8.0 + 3.0 * etasq * (8.0 + etasq)));
    s.cc1 = s.bstar * cc2;
    double cc3 = 0.0;
    if (s.ecco > 1.0e-4) cc3 = -2.0 * coef * tsi * s.j3oj2 * s.no_unkozai * o.sinio / s.ecco;
    s.x1mth2 = 1.0 - o.cosio2;
    s.cc4 = 2.0 * s.no_unkozai * coef1 * o.ao * o.omeosq *
            (s.eta * (2.0 + 0.5 * etasq) + s.ecco * (0.5 + 2.0 * etasq) -
             s.j2 * tsi / (o.ao * psisq) *
                 (-3.0 * s.con41 * (1.0 - 2.0 * eeta + etasq * (1.5 - 0.5 * eeta)) +
                  0.75 * s.x1mth2 * (2.0 * etasq - eeta * (1.0 + etasq)) * std::cos(2.0 * s.argpo)));
    s.cc5 = 2.0 * coef1 * o.ao * o.omeosq * (1.0 + 2.75 * (etasq + eeta) + eeta * etasq);
    const double cosio4 = o.cosio2 * o.cosio2;
    const double temp1 = 1.5 * s.j2 * pinvsq * s.no_unkozai;
    const double temp2 = 0.5 * temp1 * s.j2 * pinvsq;
    const double temp3 = -0.46875 * s.j4 * pinvsq * pinvsq * s.no_unkozai;
    s.mdot = s.no_unkozai + 0.5 * temp1 * o.rteosq * s.con41 +
             0.0625 * temp2 * o.rteosq * (13.0 - 78.0 * o.cosio2 + 137.0 * cosio4);
    s.argpdot = -0.5 * temp1 * o.con42 + 0.0625 * temp2 * (7.0 - 114.0 * o.cosio2 + 395.0 * cosio4) +
                temp3 * (3.0 - 36.0 * o.cosio2 + 49.0 * cosio4);
    const double xhdot1 = -temp1 * o.cosio;
    s.nodedot = xhdot1 + (0.5 * temp2 * (4.0 - 19.0 * o.cosio2) + 2.0 * temp3 * (3.0 - 7.0 * o.cosio2)) *
                             o.cosio;
    const double xpidot = s.argpdot + s.nodedot;
    s.omgcof = s.bstar * cc3 * std::cos(s.argpo);
    s.xmcof = 0.0;
    if (s.ecco > 1.0e-4) s.xmcof = -x2o3 * coef * s.bstar / eeta;
    s.nodecf = 3.5 * o.omeosq * xhdot1 * s.cc1;
    s.t2cof = 1.5 * s.cc1;
    // Avoid a divide by zero at 180 degrees inclination.
    if (std::fabs(o.cosio + 1.0) > 1.5e-12)
      s.xlcof = -0.25 * s.j3oj2 * o.sinio * (3.0 + 5.0 * o.cosio) / (1.0 + o.cosio);
    else
      s.xlcof = -0.25 * s.j3oj2 * o.sinio * (3.0 + 5.0 * o.cosio) / temp4;
    s.aycof = -0.5 * s.j3oj2 * o.sinio;
    const double delmotemp = 1.0 + s.eta * std::cos(s.mo);
    s.delmo = delmotemp * delmotemp * delmotemp;
    s.sinmao = std::sin(s.mo);
    s.x7thm1 = 7.0 * o.cosio2 - 1.0;

    // Deep space initialisation: period of 225 minutes or more.
    if ((2.0 * pi / s.no_unkozai) >= 225.0) {
      s.method = 'd';
      s.isimp = 1;
      const double tc = 0.0;
      Dscom d{};
      dscom(epoch, s.ecco, s.argpo, tc, s.inclo, s.nodeo, s.no_unkozai, s, d);
      dpper(s, s.t, true, s.ecco, s.inclo, s.nodeo, s.argpo, s.mo);

      MeanElements m{d.em, 0.0, s.inclo, 0.0, d.nm, 0.0};
      dsinit(d, tc, xpidot, o.eccsq, s, m);
    }

    // Set variables if not deep space.
    if (s.isimp != 1) {
      const double cc1sq = s.cc1 * s.cc1;
      s.d2 = 4.0 * o.ao * tsi * cc1sq;
      const double temp = s.d2 * tsi * s.cc1 / 3.0;
      s.d3 = (17.0 * o.ao + sfour) * temp;
      s.d4 = 0.5 * temp * o.ao * tsi * (221.0 * o.ao + 31.0 * sfour) * s.cc1;
      s.t3cof = s.d2 + 2.0 * cc1sq;
      s.t4cof = 0.25 * (3.0 * s.d3 + s.cc1 * (12.0 * s.d2 + 10.0 * cc1sq));
      s.t5cof = 0.2 * (3.0 * s.d4 + 12.0 * s.cc1 * s.d3 + 6.0 * s.d2 * s.d2 +
                       15.0 * cc1sq * (2.0 * s.d2 + cc1sq));
    }
  }

  // Propagate to epoch once, as the reference does, which sets s.error for
  // elements that can't be propagated at all.
  double r[3];
  double v[3];
  sgp4(s, 0.0, r, v);
}

int sgp4(Satrec& s, double tsince, double r[3], double v[3]) {
  constexpr double temp4 = 1.5e-12;
  const double vkmpersec = s.radiusearthkm * s.xke / 60.0;

  s.t = tsince;
  s.error = 0;

  // Secular gravity and atmospheric drag.
  const double xmdf = s.mo + s.mdot * s.t;
  const double argpdf = s.argpo + s.argpdot * s.t;
  const double nodedf = s.nodeo + s.nodedot * s.t;
  double argpm = argpdf;
  double mm = xmdf;
  const double t2 = s.t * s.t;
  double nodem = nodedf + s.nodecf * t2;
  double tempa = 1.0 - s.cc1 * s.t;
  double tempe = s.bstar * s.cc4 * s.t;
  double templ = s.t2cof * t2;

  if (s.isimp != 1) {
    const double delomg = s.omgcof * s.t;
    const double delmtemp = 1.0 + s.eta * std::cos(xmdf);
    const double delm = s.xmcof * (delmtemp * delmtemp * delmtemp - s.delmo);
    const double temp = delomg + delm;
    mm = xmdf + temp;
    argpm = argpdf - temp;
    const double t3 = t2 * s.t;
    const double t4 = t3 * s.t;
    tempa = tempa - s.d2 * t2 - s.d3 * t3 - s.d4 * t4;
    tempe = tempe + s.bstar * s.cc5 * (std::sin(mm) - s.sinmao);
    templ = templ + s.t3cof * t3 + t4 * (s.t4cof + s.t * s.t5cof);
  }

  double nm = s.no_unkozai;
  double em = s.ecco;
  double inclm = s.inclo;
  if (s.method == 'd') {
    const double tc = s.t;
    MeanElements m{em, argpm, inclm, mm, nm, nodem};
    double dndt = 0.0;
    dspace(s.t, tc, s, m, dndt);
    em = m.em;
    argpm = m.argpm;
    inclm = m.inclm;
    mm = m.mm;
    nm = m.nm;
    nodem = m.nodem;
  }

  if (nm <= 0.0) {
    s.error = 2;
    return s.error;
  }
  const double am = std::pow((s.xke / nm), x2o3) * tempa * tempa;
  nm = s.xke / std::pow(am, 1.5);
  em = em - tempe;

  // Fix tolerance for error recognition.
  if ((em >= 1.0) || (em < -0.001)) {
    s.error = 1;
    return s.error;
  }
  // Avoid a divide by zero.
  if (em < 1.0e-6) em = 1.0e-6;
  mm = mm + s.no_unkozai * templ;
  double xlm = mm + argpm + nodem;
  nodem = std::fmod(nodem, twopi);
  argpm = std::fmod(argpm, twopi);
  xlm = std::fmod(xlm, twopi);
  mm = std::fmod(xlm - argpm - nodem, twopi);

  // Compute extra mean quantities.
  const double sinim = std::sin(inclm);
  const double cosim = std::cos(inclm);

  // Add lunar-solar periodics.
  double ep = em;
  double xincp = inclm;
  double argpp = argpm;
  double nodep = nodem;
  double mp = mm;
  double sinip = sinim;
  double cosip = cosim;
  if (s.method == 'd') {
    dpper(s, s.t, false, ep, xincp, nodep, argpp, mp);
    if (xincp < 0.0) {
      xincp = -xincp;
      nodep = nodep + pi;
      argpp = argpp - pi;
    }
    if ((ep < 0.0) || (ep > 1.0)) {
      s.error = 3;
      return s.error;
    }
  }

  // Long period periodics.
  if (s.method == 'd') {
    sinip = std::sin(xincp);
    cosip = std::cos(xincp);
    s.aycof = -0.5 * s.j3oj2 * sinip;
    if (std::fabs(cosip + 1.0) > 1.5e-12)
      s.xlcof = -0.25 * s.j3oj2 * sinip * (3.0 + 5.0 * cosip) / (1.0 + cosip);
    else
      s.xlcof = -0.25 * s.j3oj2 * sinip * (3.0 + 5.0 * cosip) / temp4;
  }
  const double axnl = ep * std::cos(argpp);
  double temp = 1.0 / (am * (1.0 - ep * ep));
  const double aynl = ep * std::sin(argpp) + temp * s.aycof;
  const double xl = mp + argpp + nodep + temp * s.xlcof * axnl;

  // Solve Kepler's equation.
  const double u = std::fmod(xl - nodep, twopi);
  double eo1 = u;
  double tem5 = 9999.9;
  int ktr = 1;
  double sineo1 = 0.0;
  double coseo1 = 0.0;
  // The reference caps the Newton step at 0.95 rad and the loop at 10 passes.
  while ((std::fabs(tem5) >= 1.0e-12) && (ktr <= 10)) {
    sineo1 = std::sin(eo1);
    coseo1 = std::cos(eo1);
    tem5 = 1.0 - coseo1 * axnl - sineo1 * aynl;
    tem5 = (u - aynl * coseo1 + axnl * sineo1 - eo1) / tem5;
    if (std::fabs(tem5) >= 0.95) tem5 = tem5 > 0.0 ? 0.95 : -0.95;
    eo1 = eo1 + tem5;
    ktr = ktr + 1;
  }

  // Short period preliminary quantities.
  const double ecose = axnl * coseo1 + aynl * sineo1;
  const double esine = axnl * sineo1 - aynl * coseo1;
  const double el2 = axnl * axnl + aynl * aynl;
  const double pl = am * (1.0 - el2);
  if (pl < 0.0) {
    s.error = 4;
    return s.error;
  }

  const double rl = am * (1.0 - ecose);
  const double rdotl = std::sqrt(am) * esine / rl;
  const double rvdotl = std::sqrt(pl) / rl;
  const double betal = std::sqrt(1.0 - el2);
  temp = esine / (1.0 + betal);
  const double sinu = am / rl * (sineo1 - aynl - axnl * temp);
  const double cosu = am / rl * (coseo1 - axnl + aynl * temp);
  double su = std::atan2(sinu, cosu);
  const double sin2u = (cosu + cosu) * sinu;
  const double cos2u = 1.0 - 2.0 * sinu * sinu;
  temp = 1.0 / pl;
  const double temp1 = 0.5 * s.j2 * temp;
  const double temp2 = temp1 * temp;

  // Update for short period periodics.
  if (s.method == 'd') {
    const double cosisq = cosip * cosip;
    s.con41 = 3.0 * cosisq - 1.0;
    s.x1mth2 = 1.0 - cosisq;
    s.x7thm1 = 7.0 * cosisq - 1.0;
  }
  const double mrt = rl * (1.0 - 1.5 * temp2 * betal * s.con41) + 0.5 * temp1 * s.x1mth2 * cos2u;
  su = su - 0.25 * temp2 * s.x7thm1 * sin2u;
  const double xnode = nodep + 1.5 * temp2 * cosip * sin2u;
  const double xinc = xincp + 1.5 * temp2 * cosip * sinip * cos2u;
  const double mvt = rdotl - nm * temp1 * s.x1mth2 * sin2u / s.xke;
  const double rvdot = rvdotl + nm * temp1 * (s.x1mth2 * cos2u + 1.5 * s.con41) / s.xke;

  // Orientation vectors.
  const double sinsu = std::sin(su);
  const double cossu = std::cos(su);
  const double snod = std::sin(xnode);
  const double cnod = std::cos(xnode);
  const double sini = std::sin(xinc);
  const double cosi = std::cos(xinc);
  const double xmx = -snod * cosi;
  const double xmy = cnod * cosi;
  const double ux = xmx * sinsu + cnod * cossu;
  const double uy = xmy * sinsu + snod * cossu;
  const double uz = sini * sinsu;
  const double vx = xmx * cossu - cnod * sinsu;
  const double vy = xmy * cossu - snod * sinsu;
  const double vz = sini * cossu;

  // Position (km) and velocity (km/s).
  r[0] = (mrt * ux) * s.radiusearthkm;
  r[1] = (mrt * uy) * s.radiusearthkm;
  r[2] = (mrt * uz) * s.radiusearthkm;
  v[0] = (mvt * ux + rvdot * vx) * vkmpersec;
  v[1] = (mvt * uy + rvdot * vy) * vkmpersec;
  v[2] = (mvt * uz + rvdot * vz) * vkmpersec;

  // Decaying satellites.
  if (mrt < 1.0) s.error = 6;
  return s.error;
}

}  // namespace oc
