<script setup>
import { ref, watch } from "vue";

// 프로필 사진, 없거나 깨지면 닉네임 첫 글자. 감싸는 요소의 클래스는 사용하는 쪽이 정한다.
const props = defineProps({ profile: { type: Object, required: true }, tag: { type: String, default: "div" } });
const failed = ref(false);
watch(() => props.profile.photoURL, () => { failed.value = false; });
</script>

<template>
    <component :is="tag">
        <img v-if="profile.photoURL && !failed" :src="profile.photoURL" :alt="`${profile.nickname} 프로필`" @error="failed = true">
        <template v-else>{{ profile.nickname.slice(0, 1) }}</template>
    </component>
</template>
