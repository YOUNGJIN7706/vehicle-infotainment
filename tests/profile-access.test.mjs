import { test } from "node:test";
import assert from "node:assert/strict";
import { requireChatMember } from "../functions/profile-access.mjs";
import { DEFAULT_PROFILE, canUseChat, validateSignup, validateImage } from "../shared/profile-model.mjs";

function dependencies(token = { uid: "alice", firebase: { sign_in_provider: "password" } }, role = "user") {
    return {
        authorization: "Bearer test-token",
        auth: { verifyIdToken: async () => token },
        db: { collection: () => ({ doc: uid => ({ get: async () => ({ exists: role !== null, data: () => ({ role, uid }) }) }) }) },
    };
}
test("chat server rejects absent, invalid, revoked and anonymous credentials", async () => {
    await assert.rejects(requireChatMember({ ...dependencies(), authorization: "" }), error => error.status === 401);
    await assert.rejects(requireChatMember({ ...dependencies(), authorization: "Basic x" }), error => error.status === 401);
    await assert.rejects(requireChatMember({ ...dependencies(), auth: { verifyIdToken: async () => { throw new Error("revoked"); } } }), error => error.status === 401);
    await assert.rejects(requireChatMember(dependencies({ uid: "guest", firebase: { sign_in_provider: "anonymous" } })), error => error.status === 403);
});
test("chat server requires a persisted member role and accepts user/admin tokens", async () => {
    for (const role of [null, "default", "owner", "USER"]) await assert.rejects(requireChatMember(dependencies(undefined, role)), error => error.status === 403);
    for (const role of ["user", "admin"]) assert.equal(await requireChatMember(dependencies(undefined, role)), "alice");
    assert.equal(canUseChat(DEFAULT_PROFILE), false);
    assert.equal(canUseChat({ uid: "alice", role: "user" }), true);
});
test("server looks up the token UID and checks token revocation", async () => {
    let verified, lookedUp;
    const input = dependencies();
    input.auth.verifyIdToken = async (...args) => { verified = args; return { uid: "actual-user" }; };
    input.db.collection = name => { assert.equal(name, "users"); return { doc: uid => { lookedUp = uid; return { get: async () => ({ exists: true, data: () => ({ role: "user" }) }) }; } }; };
    assert.equal(await requireChatMember(input), "actual-user");
    assert.deepEqual(verified, ["test-token", true]); assert.equal(lookedUp, "actual-user");
});
test("signup rejects missing identity, short passwords and confirmation mismatches", () => {
    const valid = { nickname: "드라이버", email: "driver@example.com", password: "safe12345", confirmation: "safe12345" };
    validateSignup(valid);
    for (const patch of [{ nickname: " " }, { nickname: "a".repeat(25) }, { email: "broken" }, { password: "123" }, { confirmation: "different" }]) assert.throws(() => validateSignup({ ...valid, ...patch }));
});
test("image uploads reject executable/vector formats, empty and oversized files", () => {
    validateImage({ type: "image/png", size: 1024 });
    for (const file of [{ type: "image/svg+xml", size: 10 }, { type: "text/html", size: 10 }, { type: "image/png", size: 0 }, { type: "image/png", size: 5 * 1024 * 1024 + 1 }]) assert.throws(() => validateImage(file));
});
