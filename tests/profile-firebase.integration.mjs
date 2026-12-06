import { test, before, after } from "node:test";
import { readFile } from "node:fs/promises";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { doc, collection, getDoc, getDocs, setDoc, updateDoc, writeBatch, serverTimestamp } from "firebase/firestore";
import { ref, uploadBytes } from "firebase/storage";
let env;
const projectId = "demo-ivi-logs";
before(async () => { env = await initializeTestEnvironment({ projectId,
    firestore: { host: "127.0.0.1", port: 8080, rules: await readFile("firestore.rules", "utf8") },
    storage: { host: "127.0.0.1", port: 9199, rules: await readFile("storage.rules", "utf8") },
}); });
after(async () => { await env?.cleanup(); });
const context = uid => env.authenticatedContext(uid, { email: `${uid}@example.com`, firebase: { sign_in_provider: "password" } });
const profile = (uid, role = "user") => ({ uid, email: `${uid}@example.com`, nickname: uid, role, photoURL: "", wallpaperURL: "", createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
test("profile rules enforce private members, safe directory, and admin-only promotion", async () => {
    const uid = `member-${Date.now()}`, adminUid = `admin-${Date.now()}`;
    const db = context(uid).firestore();
    const userRef = doc(db, "users", uid), directoryRef = doc(db, "profile_directory", uid);
    await assertFails(setDoc(userRef, profile(uid, "admin")));
    const batch = writeBatch(db);
    batch.set(userRef, profile(uid)); batch.set(directoryRef, { uid, nickname: uid, photoURL: "" });
    await assertSucceeds(batch.commit());
    await assertFails(updateDoc(userRef, { role: "admin", updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(userRef, { email: "spoof@example.com", updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(userRef, { nickname: "새 이름", updatedAt: serverTimestamp() }));
    await assertFails(setDoc(directoryRef, { uid, nickname: "틀린 이름", photoURL: "" }));
    await assertFails(setDoc(directoryRef, { uid, nickname: "새 이름", photoURL: "", email: "private@example.com" }));
    const guest = env.unauthenticatedContext().firestore();
    await assertSucceeds(getDocs(collection(guest, "profile_directory")));
    await assertFails(getDocs(collection(guest, "users")));
    await assertFails(getDocs(collection(db, "users")));
    const adminDb = context(adminUid).firestore();
    await env.withSecurityRulesDisabled(async ctx => { await setDoc(doc(ctx.firestore(), "users", adminUid), profile(adminUid, "admin")); });
    await assertSucceeds(getDocs(collection(adminDb, "users")));
    await assertSucceeds(updateDoc(doc(adminDb, "users", uid), { role: "admin", updatedAt: serverTimestamp() }));
    await assertSucceeds(getDocs(collection(db, "users")));
});
test("anonymous/no-profile chat writes and other-user histories are rejected", async () => {
    const uid = `chat-${Date.now()}`;
    const db = context(uid).firestore(), target = doc(db, "chat_messages", uid, "messages", "test");
    const message = () => ({ role: "user", content: "private", createdAt: serverTimestamp() });
    await assertFails(setDoc(target, message()));
    await assertSucceeds(setDoc(doc(db, "users", uid), profile(uid)));
    await assertSucceeds(setDoc(target, message()));
    await assertFails(getDoc(doc(context("other").firestore(), "chat_messages", uid, "messages", "test")));
    const anon = env.authenticatedContext(uid, { firebase: { sign_in_provider: "anonymous" } }).firestore();
    await assertFails(getDoc(doc(anon, "chat_messages", uid, "messages", "test")));
});
test("Storage restricts upload owner, MIME and size", async () => {
    const storage = context("image-owner").storage();
    const image = new Uint8Array([1, 2, 3]);
    await assertSucceeds(uploadBytes(ref(storage, "user-media/image-owner/photo/valid"), image, { contentType: "image/png" }));
    await assertFails(uploadBytes(ref(storage, "user-media/other/photo/spoof"), image, { contentType: "image/png" }));
    await assertFails(uploadBytes(ref(storage, "user-media/image-owner/photo/vector"), image, { contentType: "image/svg+xml" }));
    await assertFails(uploadBytes(ref(storage, "user-media/image-owner/photo/large"), new Uint8Array(5 * 1024 * 1024 + 1), { contentType: "image/png" }));
});
