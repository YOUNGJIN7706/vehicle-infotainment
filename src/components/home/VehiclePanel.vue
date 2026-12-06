<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import ProfilePortrait from "../profile/ProfilePortrait.vue";
import { useAppStore } from "../../stores/app.js";
import { useAuthStore } from "../../stores/auth.js";

// ④ 운전자 프로필 + 3D 차량(model-viewer). 문·트렁크 개폐, 차량 잠금, 부품 라벨 지시선.
const ANIMATION_SECONDS = 0.85;
const DEFAULT_ORBIT = "180deg 18deg 110%";
const LOCKED_ORBIT = "45deg 68deg 110%";
const PARTS = [
    { name: "DoorLeft", anchor: "hotspot-door-left", label: "왼쪽 문", objectLabel: "왼쪽 문을", icon: ["M7 5h10l2 5v8H5v-8l2-5Z", "M7 10h10M8 14h.01"] },
    { name: "RearHatch", anchor: "hotspot-rear-hatch", label: "트렁크", objectLabel: "트렁크를", icon: ["M6 18h12l-1-9H7l-1 9Z", "m7 9 2-4h6l2 4M8 13h8"] },
    { name: "DoorRight", anchor: "hotspot-door-right", label: "오른쪽 문", objectLabel: "오른쪽 문을", icon: ["M7 5h10l2 5v8H5v-8l2-5Z", "M7 10h10M16 14h.01"] },
];
const LOCKED_LABELS = [
    { key: "locked-front", anchor: "hotspot-front-hood", className: "locked-part-status--front", label: "프렁크" },
    { key: "locked-rear", anchor: "hotspot-rear-hatch", className: "locked-part-status--rear", label: "트렁크" },
];
// DOM 순서와 같아야 겹침 회피 결과가 이전과 같다.
const ANNOTATIONS = [
    ...LOCKED_LABELS.map(({ key, anchor }) => ({ key, anchor, lockedOnly: true })),
    ...PARTS.map(({ name, anchor }) => ({ key: name, anchor, lockedOnly: false })),
];
const TIRES = [
    { slot: "hotspot-front-left-tire", position: "0.98 0.48 1.49", normal: "1 0 0", side: "left", label: "왼쪽 앞 타이어 공기압 35 psi", name: "앞 타이어", psi: 35 },
    { slot: "hotspot-front-right-tire", position: "-0.98 0.48 1.49", normal: "-1 0 0", side: "right", label: "오른쪽 앞 타이어 공기압 35 psi", name: "앞 타이어", psi: 35 },
    { slot: "hotspot-rear-left-tire", position: "0.98 0.48 -1.31", normal: "1 0 0", side: "left", label: "왼쪽 뒤 타이어 공기압 36 psi", name: "뒤 타이어", psi: 36 },
    { slot: "hotspot-rear-right-tire", position: "-0.98 0.48 -1.31", normal: "-1 0 0", side: "right", label: "오른쪽 뒤 타이어 공기압 36 psi", name: "뒤 타이어", psi: 36 },
];

const app = useAppStore();
const auth = useAuthStore();
const card = ref(null);
const model = ref(null);
const lockButton = ref(null);
const partButtons = {};
const labelElements = {};

const modelVisible = ref(false);
const loaded = ref(false);
const failed = ref(false);
const orbiting = ref(false);
const showTires = ref(false);
const locked = ref(false);
const attention = ref(false);
const progress = ref(0);
const progressText = ref("3D 차량 불러오는 중 · 0%");
const panelStyle = ref(undefined);
const fallbackText = ref("3D 차량 불러오는 중");
const viewBox = ref(undefined);
const parts = reactive(Object.fromEntries(PARTS.map(({ name }) => [name, { isOpen: false, isBusy: false, available: false, status: "열기", timer: null }])));
const positions = reactive(Object.fromEntries(ANNOTATIONS.map(({ key }) => [key, { active: false, left: "", top: "", x1: 0, y1: 0, x2: 0, y2: 0 }])));

const wrapClass = computed(() => ({
    "is-model-loaded": loaded.value, "has-model-error": failed.value, "is-orbiting": orbiting.value,
    "show-tire-pressure": showTires.value, "is-locked": locked.value,
}));
const anyBusy = () => Object.values(parts).some((part) => part.isBusy);

let dragging = false;
let revealTimer = null;
let frame = null;
let settleUntil = 0;
let resizeObserver = null;

function scheduleAnnotations() {
    // Camera damping and the final animation frame can render after camera-change.
    settleUntil = performance.now() + 100;
    if (frame === null) frame = requestAnimationFrame(updateAnnotations);
}

function updateAnnotations(now) {
    frame = null;
    const viewer = model.value;
    if (!viewer?.loaded || app.activeScreen !== "home" || document.hidden) return;
    const cardRect = card.value.getBoundingClientRect();
    const modelRect = viewer.getBoundingClientRect();
    if (!cardRect.width || !cardRect.height) return;
    if (!viewer.clientWidth || !viewer.clientHeight) {
        hideAnnotations(); // 3D 차량을 접어 둔 동안에는 지시선을 계산할 수 없다.
        return;
    }
    viewBox.value = `0 0 ${cardRect.width} ${cardRect.height}`;
    const scaleX = modelRect.width / viewer.clientWidth;
    const scaleY = modelRect.height / viewer.clientHeight;
    const centerX = modelRect.left - cardRect.left + modelRect.width / 2;
    const centerY = modelRect.top - cardRect.top + modelRect.height / 2;
    const occupied = [];
    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

    for (const { key, anchor, lockedOnly } of ANNOTATIONS) {
        const hotspot = viewer.queryHotspot(anchor);
        const position = positions[key];
        const label = labelElements[key];
        position.active = Boolean(lockedOnly === locked.value && hotspot && hotspot.canvasPosition.z < 1 && label);
        if (!position.active) continue;

        const anchorX = modelRect.left - cardRect.left + hotspot.canvasPosition.x * scaleX;
        const anchorY = modelRect.top - cardRect.top + hotspot.canvasPosition.y * scaleY;
        const width = label.offsetWidth;
        const height = label.offsetHeight;
        const angle = Math.atan2(anchorY - centerY, anchorX - centerX);
        let x = clamp(anchorX + Math.cos(angle) * (width / 2 + 26), width / 2 + 8, cardRect.width - width / 2 - 8);
        let y = clamp(anchorY + Math.sin(angle) * (height / 2 + 26), height / 2 + 8, cardRect.height - height / 2 - 42);
        // Keep nearby labels distinct when opposite doors project onto the same side.
        for (const other of occupied) {
            if (Math.abs(x - other.x) < (width + other.width) / 2 + 6 && Math.abs(y - other.y) < (height + other.height) / 2 + 6) {
                const gap = (height + other.height) / 2 + 8;
                y = other.y + gap <= cardRect.height - height / 2 - 42 ? other.y + gap : other.y - gap;
            }
        }
        y = clamp(y, height / 2 + 8, cardRect.height - height / 2 - 42);
        occupied.push({ x, y, width, height });
        const dx = anchorX - x;
        const dy = anchorY - y;
        const edge = Math.min(width / 2 / (Math.abs(dx) || 1), height / 2 / (Math.abs(dy) || 1), 1);
        Object.assign(position, { left: `${x}px`, top: `${y}px`, x1: anchorX, y1: anchorY, x2: x + dx * edge, y2: y + dy * edge });
    }

    if (dragging || anyBusy() || now < settleUntil) frame = requestAnimationFrame(updateAnnotations);
}

function hideAnnotations() {
    Object.values(positions).forEach((position) => { position.active = false; });
}

function onModelError() {
    loaded.value = false;
    failed.value = true;
    panelStyle.value = { opacity: "1", pointerEvents: "auto" };
    PARTS.forEach(({ name }) => { parts[name].available = false; });
    hideAnnotations();
    progressText.value = "이 브라우저에서 3D 렌더링을 시작하지 못했습니다.";
    fallbackText.value = "차량 모델 미리보기";
}

function onProgress(event) {
    progress.value = Math.round((event.detail?.totalProgress || 0) * 100);
    progressText.value = `3D 차량 불러오는 중 · ${progress.value}%`;
    if (progress.value >= 100) {
        loaded.value = true;
        panelStyle.value = { opacity: "0", pointerEvents: "none" };
    }
}

function onModelLoad() {
    failed.value = false;
    loaded.value = true;
    progress.value = 100;
    panelStyle.value = { opacity: "0", pointerEvents: "none" };
    const animations = new Set(model.value.availableAnimations || []);
    for (const { name } of PARTS) {
        parts[name].available = animations.has(name);
        if (!parts[name].available) parts[name].status = "사용 불가";
    }
    scheduleAnnotations();
    progressText.value = PARTS.every(({ name }) => animations.has(name))
        ? "3D 차량 및 개폐 제어 준비 완료"
        : "3D 차량 준비 완료 · 개폐 애니메이션 확인 필요";
}

function onPointerDown(event) {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    clearTimeout(revealTimer);
    revealTimer = null;
    dragging = true;
    orbiting.value = true;
    scheduleAnnotations();
}

function onCameraChange() {
    scheduleAnnotations();
    if (!dragging || typeof model.value.getCameraOrbit !== "function") {
        showTires.value = false;
        return;
    }
    showTires.value = model.value.getCameraOrbit().phi >= (42 * Math.PI) / 180;
}

function finishDrag() {
    if (!dragging) return;
    dragging = false;
    scheduleAnnotations();
    showTires.value = false;
    revealTimer = setTimeout(() => {
        orbiting.value = false;
        revealTimer = null;
    }, 220);
}

function finishTransition(part, isOpening) {
    const state = parts[part.name];
    Object.assign(state, { isOpen: isOpening, isBusy: false, timer: null, status: isOpening ? "닫기" : "열기" });
    scheduleAnnotations();
    app.showToast(`${part.objectLabel} ${isOpening ? "열었습니다." : "닫았습니다."}`);
}

function togglePart(part) {
    if (locked.value) {
        app.showToast("차량 잠금을 먼저 해제해 주세요.");
        return;
    }
    const state = parts[part.name];
    if (state.isBusy || !model.value?.loaded) return;
    const isOpening = !state.isOpen;
    state.isBusy = true;
    state.status = isOpening ? "여는 중" : "닫는 중";
    model.value.appendAnimation(part.name, {
        // 현재 포함된 model-viewer 빌드는 숫자 1에도 잘못된 경고를 출력하므로 같은 1회 재생 값을 문자열로 전달합니다.
        repetitions: "1",
        weight: 1,
        timeScale: isOpening ? 1 : -1,
        time: isOpening ? 0 : ANIMATION_SECONDS - 0.001,
        fade: false,
    });
    state.timer = setTimeout(() => finishTransition(part, isOpening), ANIMATION_SECONDS * 1000 + 120);
    scheduleAnnotations();
}

function toggleLock() {
    const shouldLock = !locked.value;
    if (shouldLock && anyBusy()) {
        app.showToast("차량 제어가 끝난 후 다시 잠가 주세요.");
        return;
    }
    if (shouldLock) PARTS.forEach((part) => { if (parts[part.name].isOpen) togglePart(part); });
    locked.value = shouldLock;
    scheduleAnnotations();
    model.value.cameraOrbit = shouldLock ? LOCKED_ORBIT : DEFAULT_ORBIT;
    app.showToast(shouldLock ? "차량을 잠갔습니다." : "차량 잠금을 해제했습니다.");
}

async function toggleModel() {
    modelVisible.value = !modelVisible.value;
    if (!modelVisible.value) return;
    await nextTick();
    if (locked.value) {
        lockButton.value?.focus({ preventScroll: true });
        app.showToast("상단의 잠금 아이콘을 눌러 잠금을 해제해 주세요.");
        return;
    }
    attention.value = false;
    requestAnimationFrame(() => { attention.value = true; });
    setTimeout(() => { attention.value = false; }, 750);
    PARTS.map(({ name }) => partButtons[name]).find((button) => button && !button.disabled)?.focus({ preventScroll: true });
    app.showToast("차량 화면에서 문과 트렁크를 제어할 수 있습니다.");
}

watch(() => app.activeScreen, scheduleAnnotations);
onMounted(() => {
    resizeObserver = new ResizeObserver(scheduleAnnotations);
    resizeObserver.observe(card.value);
    document.addEventListener("visibilitychange", scheduleAnnotations);
    window.addEventListener("pointerup", finishDrag);
    window.addEventListener("pointercancel", finishDrag);
    if (model.value?.loaded) onModelLoad();
});
onBeforeUnmount(() => {
    resizeObserver?.disconnect();
    document.removeEventListener("visibilitychange", scheduleAnnotations);
    window.removeEventListener("pointerup", finishDrag);
    window.removeEventListener("pointercancel", finishDrag);
    if (frame !== null) cancelAnimationFrame(frame);
    Object.values(parts).forEach((part) => clearTimeout(part.timer));
});
</script>

<template>
    <div ref="card" class="vehicle-card">
        <div class="profile-heading">
            <ProfilePortrait class="avatar" data-profile-avatar aria-hidden="true" :profile="auth.profile" />
            <div>
                <span>운전자 프로필</span>
                <strong data-profile-name>{{ auth.profile.nickname }}</strong>
            </div>
        </div>

        <div class="vehicle-card__top">
            <span><small>차량 상태</small><strong>내 차량</strong></span>
            <span class="gear">P</span>
        </div>

        <ProfilePortrait class="home-profile-portrait" data-profile-portrait aria-label="현재 사용자 프로필" :profile="auth.profile" :hidden="modelVisible" />
        <div class="vehicle-model-wrap" :class="wrapClass" :hidden="!modelVisible">
            <span class="model-orbit" aria-hidden="true"></span>
            <model-viewer
                id="vehicle-model" ref="model" class="vehicle-model"
                src="./assets/models/car-concept-interactive.glb?v=20260911-2"
                alt="회전하며 문과 트렁크를 제어할 수 있는 3D 차량 모델"
                variant-name="Torched Graphite"
                camera-controls disable-pan interaction-prompt="none"
                camera-orbit="180deg 18deg 110%" min-camera-orbit="auto 8deg 110%" max-camera-orbit="auto 80deg 110%"
                field-of-view="28deg" min-field-of-view="28deg" max-field-of-view="28deg"
                shadow-intensity="1" shadow-softness="0.85" environment-image="neutral" exposure="1.05" tone-mapping="commerce"
                loading="eager"
                @pointerdown="onPointerDown" @camera-change="onCameraChange" @progress="onProgress" @load="onModelLoad" @error="onModelError"
            >
                <!-- Surface anchors follow the actual animated mesh. Values: mesh, primitive, triangle vertices, barycentric weights. -->
                <span class="vehicle-surface-anchor" slot="hotspot-door-left" data-surface="69 0 259 260 257 0.333333 0.333333 0.333334" aria-hidden="true"></span>
                <span class="vehicle-surface-anchor" slot="hotspot-door-right" data-surface="50 0 117 139 115 0.333333 0.333333 0.333334" aria-hidden="true"></span>
                <span class="vehicle-surface-anchor" slot="hotspot-rear-hatch" data-surface="39 0 1085 1072 991 0.333333 0.333333 0.333334" aria-hidden="true"></span>
                <span class="vehicle-surface-anchor" slot="hotspot-front-hood" data-surface="42 0 6005 6007 6006 0.333333 0.333333 0.333334" aria-hidden="true"></span>
                <button
                    v-for="tire in TIRES" :key="tire.slot" class="tire-pressure-hotspot" :slot="tire.slot"
                    :data-position="tire.position" :data-normal="tire.normal" data-visibility-attribute="visible"
                    :data-wheel-side="tire.side" tabindex="-1" :aria-label="tire.label"
                >
                    <span><small>{{ tire.name }}</small><strong>{{ tire.psi }} psi</strong></span>
                </button>
                <div class="model-progress" slot="progress-bar" :style="panelStyle">
                    <span><i id="model-progress-bar" :style="{ width: `${progress}%` }"></i></span>
                    <small id="model-progress-text">{{ progressText }}</small>
                </div>
            </model-viewer>
            <div class="vehicle-model-fallback" role="img" aria-label="위에서 본 차량">
                <div class="vehicle-model-poster" aria-hidden="true"><img src="./assets/readme_asset/홈화면.png" alt=""></div>
                <span>{{ fallbackText }}</span>
            </div>
            <button
                id="vehicle-lock-toggle" ref="lockButton" class="vehicle-lock-toggle" type="button"
                :aria-pressed="String(locked)" :aria-label="locked ? '차량 잠금 해제' : '차량 잠금'" @click="toggleLock"
            >
                <svg class="lock-icon lock-icon--open" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10V7a5 5 0 0 1 9.4-2.4" /><rect x="5" y="10" width="14" height="10" rx="2" /><path d="M12 14v2" /></svg>
                <svg class="lock-icon lock-icon--closed" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10V7a5 5 0 0 1 10 0v3" /><rect x="5" y="10" width="14" height="10" rx="2" /><path d="M12 14v2" /></svg>
                <span data-lock-label>{{ locked ? "잠금 해제" : "차량 잠금" }}</span>
            </button>
            <div class="locked-vehicle-status" :aria-hidden="String(!locked)">
                <span
                    v-for="item in LOCKED_LABELS" :key="item.key" :ref="(element) => { labelElements[item.key] = element; }"
                    class="locked-part-status" :class="[item.className, { 'is-positioned': positions[item.key].active }]"
                    :data-vehicle-anchor="item.anchor" :style="{ left: positions[item.key].left, top: positions[item.key].top }"
                >
                    <small>{{ item.label }}</small>
                    <strong>닫힘</strong>
                </span>
            </div>
            <a class="model-license" href="https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept" target="_blank" rel="noreferrer">CC BY 4.0 · Khronos Car Concept</a>
        </div>

        <svg class="vehicle-part-lines" aria-hidden="true" :viewBox="viewBox">
            <line
                v-for="item in ANNOTATIONS" :key="item.key" :data-annotation-line="item.anchor"
                :x1="positions[item.key].x1" :y1="positions[item.key].y1" :x2="positions[item.key].x2" :y2="positions[item.key].y2"
                :style="{ display: positions[item.key].active ? '' : 'none' }"
            />
        </svg>
        <div id="vehicle-controls" class="vehicle-controls" :class="{ 'is-attention': attention }" aria-label="차량 개폐 제어" :inert="locked" :aria-hidden="String(locked)">
            <button
                v-for="part in PARTS" :key="part.name" :ref="(element) => { partButtons[part.name] = element; labelElements[part.name] = element; }"
                type="button" :data-vehicle-part="part.name" :data-vehicle-anchor="part.anchor"
                :class="{ 'is-transitioning': parts[part.name].isBusy, 'is-positioned': positions[part.name].active }"
                :style="{ left: positions[part.name].left, top: positions[part.name].top }"
                :aria-pressed="String(parts[part.name].isOpen)" :aria-label="`${part.label} ${parts[part.name].isOpen ? '닫기' : '열기'}`"
                :disabled="!loaded || !parts[part.name].available || parts[part.name].isBusy"
                @click="togglePart(part)"
            >
                <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="part.icon[0]" /><path :d="part.icon[1]" /></svg>
                <span><small>{{ part.label }}</small><strong data-control-status>{{ parts[part.name].status }}</strong></span>
            </button>
        </div>

        <button id="vehicle-control-app" class="app-button app-button--compact" type="button" aria-controls="vehicle-controls" @click="toggleModel">
            <span class="app-icon">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 17h14l-1-6-2-4H8l-2 4-1 6Zm2 0v2m10-2v2M7 12h10M8 15h.01M16 15h.01" /></svg>
            </span>
            <span><strong>차량 제어</strong><small>문 · 트렁크</small></span>
        </button>

        <div class="vehicle-stats">
            <span><small>주행 가능</small><strong>428 km</strong></span>
            <span class="battery-stat"><small>배터리</small><strong><i></i>82%</strong></span>
        </div>
    </div>
</template>
