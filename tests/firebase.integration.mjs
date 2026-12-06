import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { doc, setDoc, getDoc, updateDoc, deleteDoc, collection, query, where, getDocs, serverTimestamp } from "firebase/firestore";
import { getApps, deleteApp } from "firebase/app";
import { createFirebaseStore } from "../scripts/features/logs/firebase-store.js";

const projectId = "demo-ivi-logs";
let env;
before(async () => {
    env = await initializeTestEnvironment({ projectId, firestore: { rules: await readFile("firestore.rules", "utf8"), host: "127.0.0.1", port: 8080 } });
});
after(async () => {
    await env?.cleanup();
    await Promise.all(getApps().filter((app) => app.name === "ivi-logs").map(deleteApp));
});
const makeRaw = (ownerId, raw = "2026-09-11 09:00:00 INFO user=driver-01 ready") => ({ ownerId, raw, uploadId: "integration", fileName: "test.log", lineNumber: 1, status: "pending", createdAt: serverTimestamp() });

test("upload retry works for absent rows and skips already committed uploader rows", { timeout: 60000 }, async () => {
    const onlineDescriptor = Object.getOwnPropertyDescriptor(navigator, "onLine");
    Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
    try {
        const store = await createFirebaseStore({ mode: "emulator" });
        const upload = { id: `retry-${Date.now()}`, fileName: "retry.log", confirmed: 0, retry: true, rows: [
            { lineNumber: 1, raw: "2026-09-11 09:00:00 INFO user=retry first row" },
        ] };
        const progress = [];
        // A retry before any row was committed previously failed with permission-denied.
        await store.upload(upload, (count) => progress.push(count));
        assert.equal(upload.confirmed, 1);
        upload.confirmed = 0;
        upload.rows.push({ lineNumber: 2, raw: "2026-09-11 09:01:00 INFO user=retry second row" });
        await store.upload(upload, (count) => progress.push(count));
        assert.deepEqual(progress, [1, 2]);
        const db = env.authenticatedContext(store.ownerId).firestore();
        const documents = await getDocs(query(collection(db, "raw_telematics_logs"), where("ownerId", "==", store.ownerId), where("uploadId", "==", upload.id)));
        assert.equal(documents.size, 2);
        assert.deepEqual(documents.docs.map((entry) => entry.data().lineNumber).sort(), [1, 2]);
    } finally {
        if (onlineDescriptor) Object.defineProperty(navigator, "onLine", onlineDescriptor);
        else delete navigator.onLine;
    }
});

test("security rules share authenticated log reads and only backend can edit/normalize", async () => {
    const alice = env.authenticatedContext("alice").firestore();
    const bob = env.authenticatedContext("bob").firestore();
    const guest = env.unauthenticatedContext().firestore();
    await assertFails(setDoc(doc(guest, "raw_telematics_logs", "guest"), makeRaw("guest")));
    await assertFails(setDoc(doc(alice, "raw_telematics_logs", "spoof"), makeRaw("bob")));
    await assertFails(setDoc(doc(alice, "raw_telematics_logs", "injected"), { ...makeRaw("alice"), admin: true }));
    await assertFails(setDoc(doc(alice, "raw_telematics_logs", "oversized"), makeRaw("alice", "a".repeat(16001))));
    await assertSucceeds(setDoc(doc(alice, "raw_telematics_logs", "valid-alice"), makeRaw("alice")));
    await assertSucceeds(getDoc(doc(bob, "raw_telematics_logs", "valid-alice")));
    await assertFails(updateDoc(doc(alice, "raw_telematics_logs", "valid-alice"), { status: "processed" }));
    await assertFails(deleteDoc(doc(alice, "raw_telematics_logs", "valid-alice")));
    await assertFails(setDoc(doc(alice, "telematics_logs", "client-write"), { ownerId: "alice" }));
    await assertSucceeds(getDocs(collection(alice, "raw_telematics_logs")));
    await assertSucceeds(getDocs(query(collection(alice, "raw_telematics_logs"), where("ownerId", "==", "alice"))));
});

test("actual Firestore create triggers Functions and produces one shared normalized document", { timeout: 60000 }, async () => {
    const db = env.authenticatedContext("function-test").firestore();
    const id = `function-${Date.now()}`;
    await setDoc(doc(db, "raw_telematics_logs", id), makeRaw("function-test", '2026-09-11 09:00:00 WARN user=driver-02 sensor warning'));
    let result;
    for (let attempt = 0; attempt < 100; attempt++) {
        const raw = await getDoc(doc(db, "raw_telematics_logs", id));
        if (raw.data()?.status === "processed") { result = await getDoc(doc(db, "telematics_logs", id)); break; }
        await new Promise((resolve) => setTimeout(resolve, 400));
    }
    assert.ok(result?.exists(), "Cloud Function did not process the raw log");
    assert.equal(result.data().log.level, "WARNING");
    assert.equal(result.data().log.user, "driver-02");
    await assertSucceeds(getDoc(doc(env.authenticatedContext("other-user").firestore(), "telematics_logs", id)));
    await setDoc(doc(db, "raw_telematics_logs", `${id}-bad`), makeRaw("function-test", "bad row"));
    let failed;
    for (let attempt = 0; attempt < 100; attempt++) {
        failed = await getDoc(doc(db, "raw_telematics_logs", `${id}-bad`));
        if (failed.data()?.status === "failed") break;
        await new Promise((resolve) => setTimeout(resolve, 200));
    }
    assert.equal(failed.data().status, "failed");
    assert.ok(failed.data().error);
});
