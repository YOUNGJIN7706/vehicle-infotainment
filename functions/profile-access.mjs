// Shared server policy: never trust a role or UID provided by the browser.
export async function requireChatMember({ authorization, auth, db }) {
    const match = /^Bearer (\S+)$/.exec(authorization || "");
    if (!match) throw Object.assign(new Error("로그인 후 이용해 주세요."), { status: 401 });
    let token;
    try { token = await auth.verifyIdToken(match[1], true); }
    catch { throw Object.assign(new Error("인증이 만료되었습니다. 다시 로그인해 주세요."), { status: 401 }); }
    if (token.firebase?.sign_in_provider === "anonymous") throw Object.assign(new Error("기본 계정으로는 챗봇을 이용할 수 없습니다."), { status: 403 });
    const user = await db.collection("users").doc(token.uid).get();
    if (!user.exists || !["user", "admin"].includes(user.data().role)) throw Object.assign(new Error("사용자 프로필로 로그인해 주세요."), { status: 403 });
    return token.uid;
}
