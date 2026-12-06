<script setup>
import { computed } from "vue";
import { useAppStore } from "../../stores/app.js";

// 태블릿 화면 영역 하나. 헤더·푸터는 고정이고 활성 화면만 이 섹션으로 전환된다.
const props = defineProps({ name: { type: String, required: true }, label: { type: String, required: true } });
const app = useAppStore();
const active = computed(() => app.activeScreen === props.name);
</script>

<template>
    <section class="screen-view" :class="{ 'is-active': active }" :data-screen-view="name" :aria-label="label" :aria-hidden="String(!active)">
        <slot :active="active" />
    </section>
</template>
