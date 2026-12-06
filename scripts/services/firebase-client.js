import { initializeApp, getApps } from "firebase/app";
import { getAuth, connectAuthEmulator } from "firebase/auth";
import { getFirestore, connectFirestoreEmulator } from "firebase/firestore";
import { getStorage, connectStorageEmulator } from "firebase/storage";

export function getFirebaseClient(config) {
    const emulator = config.mode === "emulator";
    const options = emulator ? { apiKey: "demo-api-key", authDomain: "localhost", appId: "demo-ivi-app", projectId: "demo-ivi-logs", storageBucket: "demo-ivi-logs.appspot.com", ...config.firebase } : config.firebase;
    if (!options?.projectId || !options.apiKey || !options.appId || Object.values(options).some(value => String(value).startsWith("YOUR_"))) throw new Error("Firebase 웹 앱 설정을 입력해 주세요.");
    if (emulator && !options.projectId.startsWith("demo-")) throw new Error("에뮬레이터는 demo- 프로젝트를 사용하세요.");
    const app = getApps().find(entry => entry.name === "ivi-logs") || initializeApp(options, "ivi-logs");
    const auth = getAuth(app), db = getFirestore(app), storage = getStorage(app);
    if (emulator && !globalThis.__iviLogEmulatorsConnected) {
        connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
        connectFirestoreEmulator(db, "127.0.0.1", 8080);
        globalThis.__iviLogEmulatorsConnected = true;
    }
    if (emulator && !globalThis.__iviStorageEmulatorConnected) {
        connectStorageEmulator(storage, "127.0.0.1", 9199);
        globalThis.__iviStorageEmulatorConnected = true;
    }
    return { app, auth, db, storage };
}
