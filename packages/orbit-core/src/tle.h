// Fixed-column TLE parsing, as the reference twoline2rv reads it.
#ifndef ORBIT_CORE_TLE_H
#define ORBIT_CORE_TLE_H

namespace oc {

struct Satrec;

struct TleFields {
  int epochYear;      // four-digit year (57-99 => 19xx, else 20xx)
  double epochDays;   // day of year, 1-based, with fraction
  double bstar;       // 1 / Earth radii
  double ecco;
  double argpo;       // radians
  double inclo;       // radians
  double mo;          // radians
  double no_kozai;    // rad/min
  double nodeo;       // radians
};

// Reads the fields SGP4 needs. Returns false when a required column holds
// something that is not a number. Like the reference, the checksum and the
// first-derivative/second-derivative mean motion terms (unused by SGP4) are
// not validated beyond being skipped.
bool parseTle(const char* line1, const char* line2, TleFields& out);

// Julian date of a TLE epoch, computed as the reference does
// (days2mdhms + jday), so deep-space terms that depend on it match.
double tleEpochJulian(int year, double days);

// Milliseconds since 1970-01-01T00:00:00Z of the same instant.
double tleEpochUnixMs(int year, double days);

}  // namespace oc

#endif  // ORBIT_CORE_TLE_H
