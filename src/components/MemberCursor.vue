<script setup>
import { profileColor } from '../utils/profileColor'

defineProps({
  name: { type: String, required: true },
  color: { type: Number, default: undefined },
})
</script>

<template>
  <span class="member-cursor" :style="{ '--member-color': profileColor(color) }" aria-hidden="true">
    <svg width="20" height="20" viewBox="0 0 20 20">
      <path d="M2 1.5 17 8.7l-6.6 1.8-3 6.8Z" fill="currentColor" stroke="white"
            stroke-width="1.5" stroke-linejoin="round" />
    </svg>
    <span class="cursor-label">{{ name }}</span>
  </span>
</template>

<style scoped>
.member-cursor { color: var(--member-color); display: inline-flex; align-items: flex-start; pointer-events: none; user-select: none; }
.member-cursor svg { flex: none; filter: drop-shadow(0 1px 1px #35292b40); }
.cursor-label {
  max-width: 22ch;
  margin: 15px 0 0 -5px;
  overflow: hidden;
  padding: 2px 8px;
  border-radius: 3px 10px 10px 10px;
  background: var(--member-color);
  color: white;
  font-weight: 750;
  font-size: 12px;
  white-space: nowrap;
  text-overflow: ellipsis;
}
</style>
