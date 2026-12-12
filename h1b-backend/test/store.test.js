const crypto = require("crypto");
const { h1bHandle, H1B_CHUNK_SIZE } = require("../src/store");

const sha = (t) => crypto.createHash("sha256").update(t).digest("hex");
const ID = "a".repeat(64);
const OTHER = "b".repeat(64);

function memoryProps(initial) {
  const data = Object.assign({}, initial);
  return {
    data,
    get: (k) => (k in data ? data[k] : null),
    setAll: (v) => Object.assign(data, v),
    del: (k) => { delete data[k]; }
  };
}

describe("authorization", () => {
  it("rejects everyone until the owner opens a claim", () => {
    const p = memoryProps();
    expect(h1bHandle(p, { action: "get", id: ID }, sha)).toEqual({ ok: false, error: "unauthorized" });
    expect(p.data.SYNC_VERIFIER).toBeUndefined();
  });
  it("lets the first valid id claim, then only that id", () => {
    const p = memoryProps({ CLAIM_OPEN: "yes" });
    expect(h1bHandle(p, { action: "get", id: ID }, sha)).toEqual({ ok: true, rev: 0, blob: null });
    expect(p.data.SYNC_VERIFIER).toBe(sha(ID));
    expect(p.data.CLAIM_OPEN).toBeUndefined();
    expect(h1bHandle(p, { action: "get", id: OTHER }, sha).error).toBe("unauthorized");
  });
  it("rejects malformed ids even while a claim is open", () => {
    const p = memoryProps({ CLAIM_OPEN: "yes" });
    expect(h1bHandle(p, { action: "get", id: "short" }, sha).error).toBe("unauthorized");
    expect(p.data.CLAIM_OPEN).toBe("yes");
  });
});

describe("storage", () => {
  const p0 = () => memoryProps({ SYNC_VERIFIER: sha(ID) });

  it("stores a blob and bumps the revision", () => {
    const p = p0();
    expect(h1bHandle(p, { action: "put", id: ID, baseRev: 0, blob: "xyz" }, sha)).toEqual({ ok: true, rev: 1 });
    expect(h1bHandle(p, { action: "get", id: ID }, sha)).toEqual({ ok: true, rev: 1, blob: "xyz" });
  });
  it("returns the current state on a stale write", () => {
    const p = p0();
    h1bHandle(p, { action: "put", id: ID, baseRev: 0, blob: "one" }, sha);
    expect(h1bHandle(p, { action: "put", id: ID, baseRev: 0, blob: "two" }, sha))
      .toEqual({ ok: false, error: "conflict", rev: 1, blob: "one" });
  });
  it("splits large blobs into chunks and drops stale chunks", () => {
    const p = p0();
    const big = "x".repeat(H1B_CHUNK_SIZE * 2 + 5);
    h1bHandle(p, { action: "put", id: ID, baseRev: 0, blob: big }, sha);
    expect(p.data.STATE_CHUNKS).toBe("3");
    expect(h1bHandle(p, { action: "get", id: ID }, sha).blob).toBe(big);
    h1bHandle(p, { action: "put", id: ID, baseRev: 1, blob: "small" }, sha);
    expect(p.data.STATE_1).toBeUndefined();
    expect(p.data.STATE_2).toBeUndefined();
    expect(h1bHandle(p, { action: "get", id: ID }, sha).blob).toBe("small");
  });
  it("rejects empty and oversized blobs and unknown actions", () => {
    const p = p0();
    expect(h1bHandle(p, { action: "put", id: ID, baseRev: 0, blob: "" }, sha).error).toBe("bad_blob");
    expect(h1bHandle(p, { action: "put", id: ID, baseRev: 0, blob: "x".repeat(H1B_CHUNK_SIZE * 40 + 1) }, sha).error).toBe("bad_blob");
    expect(h1bHandle(p, { action: "nope", id: ID }, sha).error).toBe("bad_action");
  });
});
