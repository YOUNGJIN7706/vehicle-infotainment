import { test } from "node:test";
import assert from "node:assert/strict";
import { processRawLog } from "../functions/process-log.mjs";

function fixture(raw) {
    const records = new Map([["raw/r1", { status: "pending", ownerId: "u1", uploadId: "batch1", raw }]]);
    const ref = { id: "r1", path: "raw/r1" };
    const db = {
        collection: (name) => ({ doc: (id) => ({ path: `${name}/${id}` }) }),
        runTransaction: async (callback) => callback({
            get: async (target) => ({ exists: records.has(target.path), id: target.id, data: () => records.get(target.path) }),
            set: (target, data) => records.set(target.path, data),
            update: (target, data) => records.set(target.path, { ...records.get(target.path), ...data }),
        }),
    };
    return { db, ref, records };
}
test("repeated function events produce one clean record and a terminal raw status", async () => {
    const { db, ref, records } = fixture('2026-09-11 09:00:00 INFO user=driver-01 ready');
    await processRawLog(db, ref, () => 1);
    await processRawLog(db, ref, () => 2);
    assert.equal(records.size, 2);
    assert.equal(records.get("raw/r1").status, "processed");
    assert.equal(records.get("telematics_logs/r1").processedAt, 1);
});
test("malformed input is preserved with failure reason and no output record", async () => {
    const { db, ref, records } = fixture("broken input");
    await processRawLog(db, ref, () => 1);
    assert.equal(records.size, 1);
    assert.equal(records.get("raw/r1").status, "failed");
    assert.equal(records.get("raw/r1").raw, "broken input");
    assert.ok(records.get("raw/r1").error);
});
