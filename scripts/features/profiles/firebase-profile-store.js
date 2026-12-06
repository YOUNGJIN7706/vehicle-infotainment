import { onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, signInWithPopup, GoogleAuthProvider, EmailAuthProvider, reauthenticateWithCredential, updatePassword } from "firebase/auth";
import { collection, doc, getDoc, getDocs, onSnapshot, writeBatch, updateDoc, serverTimestamp } from "firebase/firestore";
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { getFirebaseClient } from "../../services/firebase-client.js";
import { withRequestTimeout } from "../../services/request-timeout.js";
import { DEFAULT_PROFILE, normalizeEmail, validateSignup, validateImage } from "../../../shared/profile-model.mjs";

export async function createFirebaseProfileStore(config) {
    const { auth, db, storage } = getFirebaseClient(config);
    await auth.authStateReady();
    let profile = DEFAULT_PROFILE, stopProfile = () => {}, generation = 0;
    const listeners = new Set();
    let resolveRestored;
    const restored = new Promise(resolve => { resolveRestored = resolve; });
    const emit = () => listeners.forEach(listener => listener(profile));
    async function ensureProfile(user, nickname) {
        const target = doc(db, "users", user.uid);
        if ((await getDoc(target)).exists()) return;
        const name = (nickname || user.displayName || user.email?.split("@")[0] || "운전자").trim().slice(0, 24);
        const data = { uid: user.uid, email: normalizeEmail(user.email), nickname: name, role: "user", photoURL: user.photoURL || "", wallpaperURL: "", createdAt: serverTimestamp(), updatedAt: serverTimestamp() };
        const batch = writeBatch(db);
        batch.set(target, data);
        batch.set(doc(db, "profile_directory", user.uid), { uid: user.uid, nickname: name, photoURL: data.photoURL });
        await batch.commit();
    }
    const stopAuth = onAuthStateChanged(auth, user => {
        const version = ++generation; stopProfile(); profile = DEFAULT_PROFILE; emit();
        if (!user || user.isAnonymous) { resolveRestored(); return; }
        stopProfile = onSnapshot(doc(db, "users", user.uid), snapshot => {
            if (generation !== version) return;
            profile = snapshot.exists() ? snapshot.data() : DEFAULT_PROFILE; emit(); resolveRestored();
        }, () => { profile = DEFAULT_PROFILE; emit(); resolveRestored(); });
    });
    const requireUser = () => {
        const user = auth.currentUser;
        if (!user || user.isAnonymous || profile.role === "default") throw new Error("로그인 후 이용해 주세요.");
        return user;
    };
    async function saveProfile(patch) {
        const user = requireUser();
        const next = { ...profile, ...patch };
        const batch = writeBatch(db);
        batch.update(doc(db, "users", user.uid), { ...patch, updatedAt: serverTimestamp() });
        batch.set(doc(db, "profile_directory", user.uid), { uid: user.uid, nickname: next.nickname, photoURL: next.photoURL });
        await batch.commit();
    }
    // Wait for onSnapshot before navigating home, so the route guard sees the new identity.
    async function readyUser(user) {
        if (profile.uid === user.uid) return;
        await new Promise((resolve, reject) => {
            const timer = setTimeout(() => { listeners.delete(listener); reject(new Error("프로필 연결이 지연되고 있습니다. 다시 로그인해 주세요.")); }, 10000);
            const listener = value => { if (value.uid === user.uid) { clearTimeout(timer); listeners.delete(listener); resolve(); } };
            listeners.add(listener);
        });
    }
    return {
        mode: config.mode, current: () => profile, restored,
        subscribe(listener) { listeners.add(listener); listener(profile); return () => listeners.delete(listener); },
        async listProfiles() { return (await getDocs(collection(db, "profile_directory"))).docs.map(entry => entry.data()); },
        async signup(values) {
            validateSignup(values);
            const { user } = await createUserWithEmailAndPassword(auth, normalizeEmail(values.email), values.password);
            try { await ensureProfile(user, values.nickname); await readyUser(user); }
            catch (error) { await signOut(auth); throw error; }
        },
        async login(email, password) { const { user } = await signInWithEmailAndPassword(auth, normalizeEmail(email), password); await ensureProfile(user); await readyUser(user); },
        async googleLogin() { const { user } = await signInWithPopup(auth, new GoogleAuthProvider()); await ensureProfile(user); await readyUser(user); },
        async logout() { await signOut(auth); profile = DEFAULT_PROFILE; emit(); },
        async emailExists(email) {
            const project = config.firebase?.projectId || "demo-ivi-logs";
            const base = config.mode === "emulator" ? `http://127.0.0.1:5001/${project}/asia-northeast3` : `https://asia-northeast3-${project}.cloudfunctions.net`;
            return withRequestTimeout(async signal => {
                const response = await fetch(`${base}/checkProfileEmail`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: normalizeEmail(email) }), signal });
                const result = await response.json(); if (!response.ok) throw new Error(result.error || "이메일 중복 확인에 실패했습니다."); return Boolean(result.exists);
            }, undefined, 10000);
        },
        async updateNickname(nickname) { if (!nickname.trim() || nickname.trim().length > 24) throw new Error("닉네임은 1~24자로 입력해 주세요."); await saveProfile({ nickname: nickname.trim() }); },
        async changePassword(oldPassword, password) {
            const user = requireUser();
            if (password.length < 8) throw new Error("비밀번호는 8자 이상 입력해 주세요.");
            await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, oldPassword)); await updatePassword(user, password);
        },
        async uploadImage(file, kind) {
            const user = requireUser(); validateImage(file);
            const target = ref(storage, `user-media/${user.uid}/${kind}/${crypto.randomUUID()}`);
            await uploadBytes(target, file, { contentType: file.type });
            await saveProfile({ [kind === "photo" ? "photoURL" : "wallpaperURL"]: await getDownloadURL(target) });
        },
        async listMembers() { if (profile.role !== "admin") throw new Error("관리자만 이용할 수 있습니다."); return (await getDocs(collection(db, "users"))).docs.map(entry => entry.data()); },
        async promote(uid) { if (profile.role !== "admin") throw new Error("관리자만 이용할 수 있습니다."); await updateDoc(doc(db, "users", uid), { role: "admin", updatedAt: serverTimestamp() }); },
        async getIdToken() { return requireUser().getIdToken(); },
        close() { stopAuth(); stopProfile(); listeners.clear(); },
    };
}
