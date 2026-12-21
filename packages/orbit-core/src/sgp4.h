// SGP4/SDP4 state and entry points. A C++ port of the reference
// implementation in Vallado, Crawford, Hujsak and Kelso, "Revisiting
// Spacetrack Report #3" (AIAA 2006-6753), restricted to what the hub needs:
// WGS-72 constants and the "improved" ('i') operation mode. Variable names
// and the order of floating-point operations follow the reference on
// purpose, so the published verification output (tcppver.out) reproduces to
// its printed precision; see NOTICE.
#ifndef ORBIT_CORE_SGP4_H
#define ORBIT_CORE_SGP4_H

namespace oc {

// WGS-72, the gravity model TLEs are generated against.
struct Gravity {
  static constexpr double mu = 398600.8;            // km^3/s^2
  static constexpr double radiusearthkm = 6378.135; // km
  static constexpr double j2 = 0.001082616;
  static constexpr double j3 = -0.00000253881;
  static constexpr double j4 = -0.00000165597;
};

// Everything sgp4init derives once, plus the deep-space integrator state
// sgp4 carries between calls (atime/xli/xni), exactly as the reference
// satrec. Only the fields the propagator reads are kept.
struct Satrec {
  // Gravity-derived constants, filled by sgp4init.
  double tumin, mu, radiusearthkm, xke, j2, j3, j4, j3oj2;

  int error;
  char method;  // 'n' near-Earth (SGP4) or 'd' deep space (SDP4)
  int isimp;

  // Near-Earth.
  double aycof, con41, cc1, cc4, cc5, d2, d3, d4, delmo, eta, argpdot, omgcof, sinmao, t, t2cof,
      t3cof, t4cof, t5cof, x1mth2, x7thm1, mdot, nodedot, xlcof, xmcof, nodecf;

  // Deep space.
  int irez;
  double d2201, d2211, d3210, d3222, d4410, d4422, d5220, d5232, d5421, d5433, dedt, del1, del2,
      del3, didt, dmdt, dnodt, domdt, e3, ee2, peo, pgho, pho, pinco, plo, se2, se3, sgh2, sgh3,
      sgh4, sh2, sh3, si2, si3, sl2, sl3, sl4, gsto, xfact, xgh2, xgh3, xgh4, xh2, xh3, xi2, xi3,
      xl2, xl3, xl4, xlamo, zmol, zmos, atime, xli, xni;

  // Elements at epoch (radians, rad/min) and the epoch itself.
  double bstar, ecco, argpo, inclo, mo, no_kozai, no_unkozai, nodeo;
  double jdsatepoch;  // Julian date of the epoch (UTC)
};

// The reference's sgp4init: `epoch` is days since 1949-12-31 00:00 UTC
// (jdsatepoch - 2433281.5); angles in radians, mean motion in rad/min.
void sgp4init(double epoch, double xbstar, double xecco, double xargpo, double xinclo, double xmo,
              double xno_kozai, double xnodeo, Satrec& satrec);

// The reference's sgp4: state `tsince` minutes from epoch. Returns
// satrec.error (0 on success); r (km) and v (km/s) are TEME. On errors 1-4 r
// and v are left untouched; on error 6 (decayed) they are written.
int sgp4(Satrec& satrec, double tsince, double r[3], double v[3]);

// Greenwich mean sidereal time (IAU-82) for a UT1 Julian date, radians.
double gstime(double jdut1);

}  // namespace oc

#endif  // ORBIT_CORE_SGP4_H
