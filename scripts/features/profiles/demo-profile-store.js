// Local demonstration only. These roles and credentials never authenticate with Firebase.
import { DEFAULT_PROFILE, normalizeEmail, validateSignup, validateImage } from "../../../shared/profile-model.mjs";
const KEY = "ivi-profiles-demo-v1", SESSION = "ivi-profile-session-v1";
async function digest(password, salt) {
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
    return Array.from(new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", salt: new TextEncoder().encode(salt), iterations: 100000, hash: "SHA-256" }, key, 256)), byte => byte.toString(16).padStart(2, "0")).join("");
}
export async function createDemoProfileStore() {
    const listeners = new Set();
    const read = () => JSON.parse(localStorage.getItem(KEY) || "[]");
    const write = users => localStorage.setItem(KEY, JSON.stringify(users));
    const publicUser = ({ passwordHash, salt, ...user }) => user;
    if (!localStorage.getItem(KEY)) {
        const salt = crypto.randomUUID();
        write([{ uid: "demo-admin", email: "admin@ivi.demo", nickname: "데모 관리자", role: "admin", photoURL: "", wallpaperURL: "", salt, passwordHash: await digest("IviDemo123!", salt) }]);
    }
    const current = () => publicUser(read().find(user => user.uid === localStorage.getItem(SESSION)) || DEFAULT_PROFILE);
    const emit = () => listeners.forEach(listener => listener(current()));
    const requireUser = () => { const user = current(); if (user.role === "default") throw new Error("로그인 후 이용해 주세요."); return user; };
    const update = async (patch, expectedUid = current().uid) => { const user = requireUser(); if (user.uid !== expectedUid) throw new Error("사용자가 전환되었습니다. 다시 시도해 주세요."); write(read().map(entry => entry.uid === user.uid ? { ...entry, ...patch } : entry)); emit(); };
    const handleStorage = event => { if ([KEY, SESSION].includes(event.key)) emit(); };
    window.addEventListener("storage", handleStorage);
    return {
        mode: "demo", current,
        subscribe(listener) { listeners.add(listener); listener(current()); return () => listeners.delete(listener); },
        async listProfiles() { return read().map(({ uid, nickname, photoURL }) => ({ uid, nickname, photoURL })); },
        async emailExists(email) { return read().some(user => user.email === normalizeEmail(email)); },
        async signup(values) {
            validateSignup(values); const email = normalizeEmail(values.email);
            if (await this.emailExists(email)) throw new Error("이미 가입된 이메일입니다.");
            const salt = crypto.randomUUID();
            const user = { uid: crypto.randomUUID(), email, nickname: values.nickname.trim(), role: "user", photoURL: "", wallpaperURL: "", salt, passwordHash: await digest(values.password, salt) };
            write([...read(), user]); localStorage.setItem(SESSION, user.uid); emit();
        },
        async login(email, password) {
            const user = read().find(entry => entry.email === normalizeEmail(email));
            if (!user || user.passwordHash !== await digest(password, user.salt)) throw new Error("이메일 또는 비밀번호를 확인해 주세요.");
            localStorage.setItem(SESSION, user.uid); emit();
        },
        async logout() { localStorage.removeItem(SESSION); emit(); },
        async updateNickname(nickname) { if (!nickname.trim() || nickname.trim().length > 24) throw new Error("닉네임은 1~24자로 입력해 주세요."); await update({ nickname: nickname.trim() }); },
        async changePassword(oldPassword, password) {
            if (password.length < 8) throw new Error("비밀번호는 8자 이상 입력해 주세요.");
            const user = read().find(entry => entry.uid === requireUser().uid);
            if (user.passwordHash !== await digest(oldPassword, user.salt)) throw new Error("현재 비밀번호를 확인해 주세요.");
            const salt = crypto.randomUUID(); await update({ salt, passwordHash: await digest(password, salt) }, user.uid);
        },
        async uploadImage(file, kind) {
            const user = requireUser(); validateImage(file);
            const dataURL = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(file); });
            await update({ [kind === "photo" ? "photoURL" : "wallpaperURL"]: dataURL }, user.uid);
        },
        async listMembers() { if (current().role !== "admin") throw new Error("관리자만 이용할 수 있습니다."); return read().map(publicUser); },
        async promote(uid) { if (current().role !== "admin") throw new Error("관리자만 이용할 수 있습니다."); if (!read().some(user => user.uid === uid)) throw new Error("회원을 찾을 수 없습니다."); write(read().map(user => user.uid === uid ? { ...user, role: "admin" } : user)); emit(); },
        async googleLogin() { throw new Error("Google 로그인은 Firebase 연결 후 이용할 수 있습니다."); },
        async getIdToken() { return ""; },
        close() { window.removeEventListener("storage", handleStorage); listeners.clear(); },
    };
}
