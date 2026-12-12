// Opaque encrypted-blob store for the /h1b page. The page encrypts its to-do
// ticks and practice ratings with a key derived from the vault passphrase, so
// this backend only ever sees ciphertext. Access is gated by a sync id that is
// also derived from the passphrase; only its SHA-256 is stored here.
//
// Pure logic: Code.js passes in a Script Properties adapter and a hash function
// so this file can be unit tested in Node.

var H1B_CHUNK_SIZE = 8000;   // Script Properties values are capped at 9 KB.
var H1B_MAX_CHUNKS = 40;     // 320 KB ceiling, well under the 500 KB total.
var H1B_ID_PATTERN = /^[0-9a-f]{64}$/;

/**
 * Check the caller's sync id. The first valid id is accepted only while the
 * owner has set CLAIM_OPEN=yes; claiming deletes that flag.
 * @param {{get: Function, setAll: Function, del: Function}} props
 * @param {string} id
 * @param {function(string): string} sha256Hex
 * @return {boolean}
 */
function h1bAuthorize(props, id, sha256Hex) {
  if (!H1B_ID_PATTERN.test(String(id || ""))) return false;
  var digest = sha256Hex(id);
  var verifier = props.get("SYNC_VERIFIER");
  if (verifier) return verifier === digest;
  if (props.get("CLAIM_OPEN") !== "yes") return false;
  props.setAll({ SYNC_VERIFIER: digest });
  props.del("CLAIM_OPEN");
  return true;
}

function h1bRead_(props) {
  var rev = Number(props.get("STATE_REV") || 0);
  var count = Number(props.get("STATE_CHUNKS") || 0);
  var parts = [];
  for (var i = 0; i < count; i++) parts.push(props.get("STATE_" + i) || "");
  return { rev: rev, blob: count ? parts.join("") : null };
}

/**
 * Handle one request payload: {action: "get"|"put", id, baseRev?, blob?}.
 * @return {Object} JSON-serialisable response.
 */
function h1bHandle(props, payload, sha256Hex) {
  payload = payload || {};
  if (!h1bAuthorize(props, payload.id, sha256Hex)) return { ok: false, error: "unauthorized" };

  var current = h1bRead_(props);
  if (payload.action === "get") return { ok: true, rev: current.rev, blob: current.blob };

  if (payload.action === "put") {
    if (Number(payload.baseRev) !== current.rev) {
      return { ok: false, error: "conflict", rev: current.rev, blob: current.blob };
    }
    var blob = String(payload.blob || "");
    if (!blob || blob.length > H1B_CHUNK_SIZE * H1B_MAX_CHUNKS) return { ok: false, error: "bad_blob" };

    var oldCount = Number(props.get("STATE_CHUNKS") || 0);
    var update = {};
    var count = Math.ceil(blob.length / H1B_CHUNK_SIZE);
    for (var i = 0; i < count; i++) update["STATE_" + i] = blob.slice(i * H1B_CHUNK_SIZE, (i + 1) * H1B_CHUNK_SIZE);
    update.STATE_CHUNKS = String(count);
    update.STATE_REV = String(current.rev + 1);
    props.setAll(update);
    for (var j = count; j < oldCount; j++) props.del("STATE_" + j);
    return { ok: true, rev: current.rev + 1 };
  }
  return { ok: false, error: "bad_action" };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { h1bHandle: h1bHandle, h1bAuthorize: h1bAuthorize, H1B_CHUNK_SIZE: H1B_CHUNK_SIZE };
}
