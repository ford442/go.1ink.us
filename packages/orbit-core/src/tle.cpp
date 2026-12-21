// Fixed-column TLE reader. Field positions and the implied-decimal rules
// follow the reference twoline2rv; the numeric conversion is our own (no
// libc strtod/sscanf, so no locale code in the .wasm) and is correctly
// rounded for every field a TLE can hold: at most 15 significant digits form
// an exact integer, which a single division by an exact power of ten rounds
// once — the same result strtod gives.
#include "tle.h"

#include <cmath>

namespace oc {
namespace {

constexpr double pi = 3.14159265358979323846;
constexpr double deg2rad = pi / 180.0;
constexpr double xpdotp = 1440.0 / (2.0 * pi);  // 229.1831180523293

// Exact powers of ten (every one up to 1e22 is representable).
constexpr double kPow10[] = {1e0, 1e1, 1e2,  1e3,  1e4,  1e5,  1e6,  1e7,
                             1e8, 1e9, 1e10, 1e11, 1e12, 1e13, 1e14, 1e15};
// Correctly rounded negative powers, what pow(10.0, -n) returns.
constexpr double kPow10Neg[] = {1e0, 1e-1, 1e-2, 1e-3, 1e-4, 1e-5, 1e-6, 1e-7, 1e-8, 1e-9};

// Length of the line up to NUL / CR / LF.
int lineLength(const char* line) {
  int n = 0;
  while (line[n] != '\0' && line[n] != '\r' && line[n] != '\n' && n < 128) ++n;
  return n;
}

bool isDigit(char c) { return c >= '0' && c <= '9'; }

// Columns [begin, end) of `line` as a decimal: optional surrounding blanks,
// optional sign, digits with at most one '.'. At least one digit required.
bool parseDecimal(const char* line, int length, int begin, int end, double& out) {
  if (end > length) return false;
  int i = begin;
  while (i < end && line[i] == ' ') ++i;
  bool negative = false;
  if (i < end && (line[i] == '+' || line[i] == '-')) {
    negative = line[i] == '-';
    ++i;
  }
  double mantissa = 0.0;  // exact while digits <= 15
  int digits = 0;
  int fractionDigits = 0;
  bool seenPoint = false;
  for (; i < end && line[i] != ' '; ++i) {
    const char c = line[i];
    if (c == '.') {
      if (seenPoint) return false;
      seenPoint = true;
    } else if (isDigit(c)) {
      if (digits >= 15) return false;
      mantissa = mantissa * 10.0 + static_cast<double>(c - '0');
      ++digits;
      if (seenPoint) ++fractionDigits;
    } else {
      return false;
    }
  }
  while (i < end && line[i] == ' ') ++i;
  if (i != end || digits == 0) return false;
  const double value = mantissa / kPow10[fractionDigits];
  out = negative ? -value : value;
  return true;
}

// The packed "±NNNNN±N" exponent fields of line 1 (second derivative of mean
// motion, BSTAR): mantissa sign at `begin` (blank, '+' or '-'), five digits
// with an implied leading decimal point, then a signed one-digit exponent.
// Blanks in the mantissa read as zeros, as in the reference.
bool parsePackedExponent(const char* line, int length, int begin, double& out) {
  if (begin + 8 > length) return false;
  const char sign = line[begin];
  if (sign != ' ' && sign != '+' && sign != '-') return false;
  double mantissa = 0.0;
  for (int i = begin + 1; i < begin + 6; ++i) {
    const char c = line[i] == ' ' ? '0' : line[i];
    if (!isDigit(c)) return false;
    mantissa = mantissa * 10.0 + static_cast<double>(c - '0');
  }
  const char expSign = line[begin + 6];
  const char expDigit = line[begin + 7];
  if ((expSign != ' ' && expSign != '+' && expSign != '-') || !isDigit(expDigit)) return false;
  const int exponent = expDigit - '0';
  // The reference reads "±.NNNNN" and then multiplies by pow(10, exp).
  double value = mantissa / kPow10[5];
  if (sign == '-') value = -value;
  out = value * (expSign == '-' ? kPow10Neg[exponent] : kPow10[exponent]);
  return true;
}

// Days from 1970-01-01 to the given proleptic Gregorian date (Howard
// Hinnant's days_from_civil).
long long daysFromCivil(long long y, unsigned m, unsigned d) {
  y -= m <= 2 ? 1 : 0;
  const long long era = (y >= 0 ? y : y - 399) / 400;
  const unsigned yoe = static_cast<unsigned>(y - era * 400);
  const unsigned doy = (153 * (m + (m > 2 ? -3 : 9)) + 2) / 5 + d - 1;
  const unsigned doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
  return era * 146097 + static_cast<long long>(doe) - 719468;
}

}  // namespace

bool parseTle(const char* line1, const char* line2, TleFields& out) {
  if (line1 == nullptr || line2 == nullptr) return false;
  const int len1 = lineLength(line1);
  const int len2 = lineLength(line2);
  if (len1 < 61 || len2 < 63) return false;
  if (line1[0] != '1' || line2[0] != '2') return false;

  double year2 = 0.0;
  if (!parseDecimal(line1, len1, 18, 20, year2)) return false;
  if (!parseDecimal(line1, len1, 20, 32, out.epochDays)) return false;
  if (!parsePackedExponent(line1, len1, 53, out.bstar)) return false;

  // The eccentricity's decimal point is implied and leading; blanks are zeros.
  double ecc = 0.0;
  for (int i = 26; i < 33; ++i) {
    const char c = line2[i] == ' ' ? '0' : line2[i];
    if (!isDigit(c)) return false;
    ecc = ecc * 10.0 + static_cast<double>(c - '0');
  }
  out.ecco = ecc / kPow10[7];

  double incl = 0.0;
  double node = 0.0;
  double argp = 0.0;
  double mean = 0.0;
  double motion = 0.0;
  if (!parseDecimal(line2, len2, 8, 16, incl)) return false;
  if (!parseDecimal(line2, len2, 17, 25, node)) return false;
  if (!parseDecimal(line2, len2, 34, 42, argp)) return false;
  if (!parseDecimal(line2, len2, 43, 51, mean)) return false;
  if (!parseDecimal(line2, len2, 52, 63, motion)) return false;

  const int yy = static_cast<int>(year2);
  out.epochYear = yy < 57 ? yy + 2000 : yy + 1900;
  out.no_kozai = motion / xpdotp;  // rad/min
  out.inclo = incl * deg2rad;
  out.nodeo = node * deg2rad;
  out.argpo = argp * deg2rad;
  out.mo = mean * deg2rad;
  return out.epochDays >= 1.0 && out.epochDays < 367.0;
}

double tleEpochJulian(int year, double days) {
  // days2mdhms
  int lmonth[13] = {0, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31};
  if (year % 4 == 0) lmonth[2] = 29;
  const int dayofyr = static_cast<int>(std::floor(days));
  int i = 1;
  int inttemp = 0;
  while ((dayofyr > inttemp + lmonth[i]) && (i < 12)) {
    inttemp = inttemp + lmonth[i];
    i = i + 1;
  }
  const int mon = i;
  const int day = dayofyr - inttemp;
  double temp = (days - dayofyr) * 24.0;
  const double hr = std::floor(temp);
  temp = (temp - hr) * 60.0;
  const double minute = std::floor(temp);
  const double sec = (temp - minute) * 60.0;

  // jday
  return 367.0 * year - std::floor((7 * (year + std::floor((mon + 9) / 12.0))) * 0.25) +
         std::floor(275 * mon / 9.0) + day + 1721013.5 + ((sec / 60.0 + minute) / 60.0 + hr) / 24.0;
}

double tleEpochUnixMs(int year, double days) {
  const double startOfYear = static_cast<double>(daysFromCivil(year, 1, 1)) * 86400000.0;
  return startOfYear + (days - 1.0) * 86400000.0;
}

}  // namespace oc
