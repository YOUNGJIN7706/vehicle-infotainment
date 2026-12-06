// Copy to scripts/firebase.config.js. This is a public web config, never a service-account key.
window.IVI_LOG_CONFIG = {
    mode: "firebase", // "demo" | "firebase" | "emulator"
    firebase: {
        apiKey: "YOUR_FIREBASE_WEB_API_KEY",
        authDomain: "YOUR_PROJECT.firebaseapp.com",
        projectId: "YOUR_PROJECT",
        appId: "YOUR_FIREBASE_WEB_APP_ID",
        storageBucket: "YOUR_PROJECT.firebasestorage.app",
    },
};
// Local emulator: mode: "emulator", firebase: { projectId: "demo-ivi-logs" }
