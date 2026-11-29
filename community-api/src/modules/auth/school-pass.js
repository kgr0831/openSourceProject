const { createHmac, timingSafeEqual } = require("node:crypto");

// The timetable's sign-in service hands the browser a pass right after a school sign-in:
// "<accountKey>.<expiry in seconds>.<HMAC-SHA256 signature>", valid for at most two minutes.
// The board learns only the hashed LMS account id, never the student number or the password.
function readSchoolPass(pass, secret, now = Date.now()) {
  if (!secret || typeof pass !== "string" || pass.length > 200) return null;
  const [accountKey, expiry, signature, extra] = pass.split(".");
  if (extra !== undefined || !/^[a-f0-9]{24}$/.test(accountKey || "") || !/^\d{10}$/.test(expiry || "") || !signature) return null;
  const seconds = Math.floor(now / 1000);
  if (Number(expiry) < seconds || Number(expiry) > seconds + 120) return null;
  const expected = createHmac("sha256", secret).update(`board-pass\0${accountKey}.${expiry}`).digest();
  const given = Buffer.from(signature, "base64url");
  return given.length === expected.length && timingSafeEqual(given, expected) ? accountKey : null;
}

module.exports = { readSchoolPass };
