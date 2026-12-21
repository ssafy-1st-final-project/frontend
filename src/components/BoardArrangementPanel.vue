<script setup>
// 정리 축과 제안된 묶음을 표시하고 적용 여부를 받습니다.
import { computed } from 'vue'

const props = defineProps({
  axis: { type: String, required: true },
  preview: { type: Object, default: null },
  pending: { type: String, default: '' },
  error: { type: String, default: '' },
})

const emit = defineEmits(['choose-axis', 'retry', 'apply', 'close'])
const reasons = {
  NO_MODEL_NEEDED: 'AI로 더 분류할 카드가 없어 기본 규칙으로 정리했어요.',
  AI_DISABLED: '현재 AI를 사용할 수 없어 기본 규칙으로 정리했어요.',
  BUDGET_BLOCKED: '서비스의 AI 사용 한도에 도달해 기본 규칙으로 정리했어요.',
  MODEL_FAILED: 'AI 응답을 받지 못해 기본 규칙으로 정리했어요.',
  INVALID_OUTPUT: 'AI 응답 형식이 맞지 않아 기본 규칙으로 정리했어요.',
}
const ruleMessage = computed(() => {
  const code = props.preview?.reason
  return Object.hasOwn(reasons, code) ? reasons[code] : '기본 규칙으로 정리했어요.'
})
const canRetry = computed(() => ['MODEL_FAILED', 'INVALID_OUTPUT'].includes(props.preview?.reason))
</script>

<template>
  <aside id="board-arrangement-panel" class="arrangement-panel" aria-labelledby="arrangement-title">
    <div class="arrangement-body">
      <h2 id="arrangement-title">AI로 정리</h2>
      <p class="help">이 미리보기는 나에게만 보여요.</p>

      <fieldset :disabled="Boolean(pending)">
        <legend>정리 기준</legend>
        <div class="axis-options">
          <button class="button quiet" type="button" :aria-pressed="axis === 'REGION'"
                  @click="emit('choose-axis', 'REGION')">권역</button>
          <button class="button quiet" type="button" :aria-pressed="axis === 'THEME'"
                  @click="emit('choose-axis', 'THEME')">테마</button>
        </div>
      </fieldset>

      <p v-if="pending === 'preview'" class="help" role="status">AI로 정리 중이에요.</p>
      <p v-if="error" class="form-error" role="alert">{{ error }}</p>
      <button v-if="error && !preview && !pending" class="button quiet" type="button"
              @click="emit('choose-axis', axis)">다시 시도</button>

      <template v-if="preview">
        <div v-if="preview.mode === 'RULE_ONLY'" class="rule-info">
          <p class="help" role="status">{{ ruleMessage }}</p>
          <button v-if="canRetry" class="button quiet" type="button" :disabled="Boolean(pending)"
                  @click="emit('retry')">AI 다시 시도</button>
        </div>
        <ul class="groups" aria-label="제안한 묶음">
          <li v-for="group in preview.groups" :key="group.key">
            <span class="group-marker" :class="{ unclassified: group.key === 'UNCLASSIFIED' }" aria-hidden="true" />
            <span>{{ group.key === 'UNCLASSIFIED' ? '미분류' : group.key }}</span>
            <strong>{{ group.cardCount }}장</strong>
          </li>
        </ul>
        <p class="preview-guide">회색 점선은 이전 위치, 감귤색 점선은 제안 위치예요.</p>
        <p class="help">미리보기 이후 다른 사람이 변경한 카드는 건너뛰어요.</p>
      </template>
    </div>
    <div class="arrangement-actions">
      <button class="button quiet" type="button" :disabled="Boolean(pending)" @click="emit('close')">닫기</button>
      <button class="button primary" type="button" :disabled="!preview || Boolean(pending)" @click="emit('apply')">
        {{ pending === 'apply' ? '옮기는 중…' : preview ? `${preview.items.length}장 옮기기` : '옮기기' }}
      </button>
    </div>
  </aside>
</template>

<style scoped>
.arrangement-panel {
  display: flex;
  flex-direction: column;
  min-height: 0;
  border-radius: 16px;
  background: var(--paper);
  box-shadow: var(--shadow);
}
.arrangement-body { display: grid; align-content: start; gap: 12px; overflow: auto; padding: 20px; }
h2 { font-size: 18px; }
fieldset { min-width: 0; margin: 0; padding: 0; border: 0; }
legend { margin-bottom: 6px; font-weight: 800; }
.axis-options { display: flex; gap: 4px; padding: 3px; border-radius: 10px; background: var(--sky); }
.axis-options .button { flex: 1; min-height: 36px; font-weight: 700; }
.axis-options [aria-pressed="true"] { background: var(--paper); box-shadow: var(--shadow); }
.rule-info { display: grid; justify-items: start; gap: 6px; word-break: keep-all; }
.groups { margin: 0; padding: 0; list-style: none; }
.groups li {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 9px;
  padding: 8px 0;
  border-bottom: 1px solid var(--line);
}
.group-marker { width: 11px; height: 11px; border-radius: 3px; background: #ffc749; }
.group-marker.unclassified { border: 1px dashed var(--muted); background: var(--line); }
.preview-guide { padding: 10px; border-radius: 10px; background: #fff4cf; font-size: 12px; }
.arrangement-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: auto;
  padding: 12px 16px;
  border-top: 1px solid var(--line);
}
</style>
