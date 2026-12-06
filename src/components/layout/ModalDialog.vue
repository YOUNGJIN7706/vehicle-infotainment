<script setup>
import { onMounted, ref, watch } from "vue";

// <dialog>를 showModal()/close()로 여닫는 v-model 래퍼. Esc·form[method=dialog]로 닫혀도 상태를 맞춘다.
const open = defineModel({ type: Boolean, default: false });
const dialog = ref(null);
const sync = (value) => {
    if (!dialog.value) return;
    if (value && !dialog.value.open) dialog.value.showModal();
    if (!value && dialog.value.open) dialog.value.close();
};
watch(open, sync);
onMounted(() => sync(open.value));
defineExpose({ element: dialog });
</script>

<template>
    <dialog ref="dialog" @close="open = false"><slot /></dialog>
</template>
