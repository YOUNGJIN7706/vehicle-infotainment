<script setup>
import ModalDialog from "./ModalDialog.vue";
import { useAppStore } from "../../stores/app.js";

// F402: 기본(SSAFY) 계정이 챗봇에 들어오려 할 때 띄우는 안내.
const app = useAppStore();
function switchUser() {
    app.accessDialogOpen = false;
    app.navigate("profiles");
}
</script>

<template>
    <ModalDialog id="access-dialog" v-model="app.accessDialogOpen" class="account-dialog" aria-labelledby="access-heading">
        <h2 id="access-heading">로그인이 필요합니다</h2>
        <p>기본 계정으로는 챗봇을 이용할 수 없습니다.</p>
        <div class="account-actions">
            <button id="access-login" type="button" @click="switchUser">사용자 전환</button>
            <form method="dialog"><button>확인</button></form>
        </div>
    </ModalDialog>
</template>
