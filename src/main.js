import { createApp } from "vue";
import { createPinia } from "pinia";
import App from "./App.vue";
import { installGlobalBridge } from "./bridge.js";
import { useAppStore } from "./stores/app.js";
import { useAuthStore } from "./stores/auth.js";
import { useLocationStore } from "./stores/location.js";

const pinia = createPinia();
const vueApp = createApp(App).use(pinia);

const app = useAppStore(pinia);
const auth = useAuthStore(pinia);
const location = useLocationStore(pinia);
installGlobalBridge({ app, auth, location });

app.start();
vueApp.mount("#app");
location.start();
void auth.initialize();
