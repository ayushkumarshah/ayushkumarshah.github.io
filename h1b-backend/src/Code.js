// Apps Script entry point for the /h1b sync store. See store.js for the logic
// and DEPLOY.md for setup.

function h1bProps_() {
  var properties = PropertiesService.getScriptProperties();
  return {
    get: function (key) { return properties.getProperty(key); },
    setAll: function (values) { properties.setProperties(values, false); },
    del: function (key) { properties.deleteProperty(key); }
  };
}

function h1bSha256Hex_(text) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(text), Utilities.Charset.UTF_8);
  return bytes.map(function (b) { return ("0" + (b & 0xff).toString(16)).slice(-2); }).join("");
}

function h1bJson_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  var payload;
  try {
    payload = JSON.parse((e && e.postData && e.postData.contents) || "{}");
  } catch (error) {
    return h1bJson_({ ok: false, error: "bad_json" });
  }
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return h1bJson_({ ok: false, error: "busy" });
  try {
    return h1bJson_(h1bHandle(h1bProps_(), payload, h1bSha256Hex_));
  } finally {
    lock.releaseLock();
  }
}

// Run once from the editor, then unlock /h1b/ on any device: the first unlock
// pairs that passphrase with this store and closes pairing again.
function openH1bPairing() {
  PropertiesService.getScriptProperties().setProperty("CLAIM_OPEN", "yes");
  Logger.log("Pairing open: unlock /h1b/ now");
}

// Run from the editor to forget the paired passphrase and stored data, e.g.
// after changing the vault passphrase. Then set CLAIM_OPEN=yes again.
function resetH1bSync() {
  PropertiesService.getScriptProperties().getKeys().forEach(function (key) {
    if (key === "SYNC_VERIFIER" || key.indexOf("STATE_") === 0) {
      PropertiesService.getScriptProperties().deleteProperty(key);
    }
  });
  Logger.log("H-1B sync reset; set CLAIM_OPEN=yes to pair again");
}
