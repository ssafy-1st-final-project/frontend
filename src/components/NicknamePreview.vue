<script setup>
import MemberCursor from './MemberCursor.vue'

defineProps({
  nickname: { type: String, required: true },
  color: { type: Number, default: undefined },
})
</script>

<template>
  <div class="nickname-preview">
    <MemberCursor :name="nickname.trim() || '닉네임'" :color="color" />
    <p class="help">다른 사람 화면에서 이렇게 보입니다.</p>
  </div>
</template>

<style scoped>
.nickname-preview { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-width: 0; padding: 12px; border-radius: 10px; background: var(--sky); }
</style>
