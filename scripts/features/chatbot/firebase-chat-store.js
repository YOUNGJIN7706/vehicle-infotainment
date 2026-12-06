// F314 Firebase/에뮬레이터 모드: 로그 기능과 같은 Firebase 앱("ivi-logs")과 같은
// 인증된 회원 세션을 재사용해, 사용자별 chat_messages/{uid}/messages 하위 컬렉션에 저장한다.
import { getFirebaseClient } from "../../services/firebase-client.js";
import {
    collection, query, orderBy, limit,
    getDocs, addDoc, writeBatch, serverTimestamp,
} from "firebase/firestore";

const MAX_MESSAGES = 200;

export async function createFirebaseChatStore(config) {
    const emulator = config.mode === "emulator";
    const { auth, db } = getFirebaseClient(config);
    await auth.authStateReady();
    const user = auth.currentUser;
    if (!user || user.isAnonymous) throw new Error("사용자 프로필로 로그인해 주세요.");
    const messagesRef = collection(db, "chat_messages", user.uid, "messages");

    return {
        mode: emulator ? "emulator" : "firebase",
        ownerId: user.uid,
        async list() {
            const snapshot = await getDocs(query(messagesRef, orderBy("createdAt", "asc"), limit(MAX_MESSAGES)));
            return snapshot.docs.map((entry) => {
                const data = entry.data();
                return {
                    id: entry.id,
                    role: data.role,
                    content: data.content,
                    createdAt: data.createdAt?.toDate?.().toISOString() || new Date().toISOString(),
                };
            });
        },
        async append(message) {
            await addDoc(messagesRef, {
                role: message.role,
                content: message.content,
                createdAt: serverTimestamp(),
            });
        },
        async clear() {
            const snapshot = await getDocs(query(messagesRef, limit(500)));
            if (!snapshot.size) return;
            const batch = writeBatch(db);
            snapshot.docs.forEach((entry) => batch.delete(entry.ref));
            await batch.commit();
        },
        close() {},
    };
}
