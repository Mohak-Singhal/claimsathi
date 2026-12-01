"use strict";

const fs = require("node:fs");
const path = require("node:path");

// Return the credential only to the SIE SDK constructor; never put it in
// logs, diagnostics, check reports, URLs, or process environment exports.
function readSIECredential(env = process.env) {
  const file = env.SIE_API_KEY_FILE;
  const raw = env.SIE_API_KEY;
  if (file) {
    if (raw) throw Error("SIE_CREDENTIAL_SOURCE_AMBIGUOUS");
    if (typeof file !== "string" || !path.isAbsolute(file))
      throw Error("SIE_CREDENTIAL_FILE_ABSOLUTE_PATH_REQUIRED");
    const fd = fs.openSync(file,
      fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
    try {
      const stat = fs.fstatSync(fd);
      if (!stat.isFile() || stat.size < 1 || stat.size > 4096 ||
          (stat.mode & 0o077) !== 0)
        throw Error("SIE_CREDENTIAL_FILE_PERMISSIONS_OR_SIZE_INVALID");
      const key = fs.readFileSync(fd, "utf8").trim();
      if (key.length < 8 || key.length > 4096 || /\s/u.test(key))
        throw Error("SIE_CREDENTIAL_CONTENT_INVALID");
      return key;
    } finally {
      fs.closeSync(fd);
    }
  }
  if (env.NODE_ENV === "production")
    throw Error("PRODUCTION_SIE_CREDENTIAL_FILE_REQUIRED");
  return typeof raw === "string" && raw.length ? raw : undefined;
}

// Safe to use in an offline production preflight: it never returns the key.
function sieCredentialReady(env = process.env) {
  try { return Boolean(readSIECredential(env)); }
  catch { return false; }
}

module.exports = { readSIECredential, sieCredentialReady };
