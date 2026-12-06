<script setup>
import { computed } from "vue";
import { LEVELS } from "../../../shared/log-model.mjs";
import { kstDay } from "../../../shared/telemetry-analytics.mjs";
import { emptyFilters } from "../../../scripts/features/dashboard/dashboard-filters.js";

// ④ 시각화 필터링 조건: 시작일/종료일 캘린더, 로그 레벨, 사용자(종합/개별).
const DAY_MS = 86400000;
const RANGES = [
    { key: "today", label: "오늘", days: 1 },
    { key: "7d", label: "7일", days: 7 },
    { key: "30d", label: "30일", days: 30 },
    { key: "all", label: "전체", days: 0 },
];
const filters = defineModel({ type: Object, required: true });
const props = defineProps({ users: { type: Array, default: () => [] }, error: { type: String, default: "" } });

const update = (patch) => { filters.value = { ...filters.value, ...patch }; };
function range(days) {
    if (!days) return { start: "", end: "" };
    const now = Date.now();
    return { start: kstDay(now - (days - 1) * DAY_MS), end: kstDay(now) };
}
const activeRange = computed(() => RANGES.find(({ days }) => {
    const expected = range(days);
    return expected.start === filters.value.start && expected.end === filters.value.end;
})?.key || "");
function toggleLevel(level) {
    const selected = new Set(filters.value.levels);
    if (selected.has(level)) selected.delete(level); else selected.add(level);
    update({ levels: LEVELS.filter((entry) => selected.has(entry)) });
}
// Keep a user that disappeared from the recent window selectable instead of silently resetting it.
const userOptions = computed(() => filters.value.user && !props.users.includes(filters.value.user) ? [...props.users, filters.value.user] : props.users);
</script>

<template>
    <form class="dash-filters" role="search" aria-label="시각화 필터" @submit.prevent>
        <label>시작일 · KST<input type="date" name="start" :value="filters.start" @change="update({ start: $event.target.value })"></label>
        <label>종료일 · KST<input type="date" name="end" :value="filters.end" @change="update({ end: $event.target.value })"></label>
        <div class="dash-ranges" role="group" aria-label="빠른 기간 선택">
            <button v-for="item in RANGES" :key="item.key" type="button" :aria-pressed="String(activeRange === item.key)" @click="update(range(item.days))">{{ item.label }}</button>
        </div>
        <fieldset class="dash-levels">
            <legend>로그 레벨</legend>
            <button v-for="level in LEVELS" :key="level" type="button" :class="`lv-${level.toLowerCase()}`" :aria-pressed="String(filters.levels.includes(level))" @click="toggleLevel(level)">{{ level }}</button>
        </fieldset>
        <label class="dash-user">사용자
            <select name="user" :value="filters.user" @change="update({ user: $event.target.value })">
                <option value="">전체 사용자 · 종합</option>
                <option v-for="user in userOptions" :key="user" :value="user">{{ user }} · 개별</option>
            </select>
        </label>
        <button type="button" class="dash-reset" @click="filters = emptyFilters()">초기화</button>
    </form>
    <p v-if="error" class="dash-error" role="alert">{{ error }}</p>
</template>
