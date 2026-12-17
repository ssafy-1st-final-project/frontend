<script setup>
// 새 보드의 초대 링크를 확인하고 클립보드에 복사합니다.
import { computed, onUnmounted, ref, useTemplateRef } from 'vue'
import { useRouter } from 'vue-router'
import { ApiError } from '../api'
import { requestBoardInviteLink } from '../api/invites'
import { inviteRoute } from '../utils/inviteNavigation'

const props = defineProps({
  boardId: { type: Number, required: true },
})
const router = useRouter()
const dialog = useTemplateRef('dialog')
const linkInput = useTemplateRef('linkInput')
const status = ref('loading')
const feedback = ref('')
const inviteToken = ref('')
let invitationRequest

const inviteUrl = computed(() => new URL(
  router.resolve(inviteRoute(inviteToken.value)).href,
  window.location.origin,
).href)

function cancelLookup() {
  invitationRequest?.abort()
}
onUnmounted(cancelLookup)

// 초대를 열 때 서버에서 현재 계정의 공유 권한과 초대 링크를 확인합니다.
async function loadInviteLink() {
  cancelLookup()
  const controller = new AbortController()
  invitationRequest = controller
  status.value = 'loading'
  feedback.value = ''
  inviteToken.value = ''
  try {
    const detail = await requestBoardInviteLink(props.boardId, controller.signal)
    if (controller.signal.aborted) return
    inviteToken.value = detail.inviteToken
    status.value = 'ready'
  } catch (error) {
    if (controller.signal.aborted) return
    status.value = error instanceof ApiError && error.status === 404 ? 'missing' : 'error'
  }
}

function open() {
  dialog.value.showModal()
  void loadInviteLink()
}

async function copyLink() {
  try {
    await navigator.clipboard.writeText(inviteUrl.value)
    feedback.value = '초대 링크를 복사했어요.'
  } catch {
    linkInput.value?.focus()
    linkInput.value?.select()
    feedback.value = '선택된 링크를 직접 복사해 주세요.'
  }
}
</script>

<template>
  <button class="button primary invite-trigger" type="button" aria-haspopup="dialog" @click="open">초대</button>
  <dialog ref="dialog" class="share-dialog" aria-labelledby="share-invite-title" @close="cancelLookup">
    <h2 id="share-invite-title">보드 초대 링크</h2>
    <template v-if="status === 'ready'">
      <p class="help">일행에게 링크를 보내세요.</p>
      <div class="field">
        <label for="board-invite-link">초대 링크</label>
        <input id="board-invite-link" ref="linkInput" :value="inviteUrl" readonly>
      </div>
    </template>
    <p v-else-if="status === 'loading'" role="status">초대 링크를 확인하는 중이에요.</p>
    <p v-else-if="status === 'missing'" class="form-error" role="alert">사용할 수 있는 초대 링크가 없어요.</p>
    <p v-else class="form-error" role="alert">초대 링크를 불러오지 못했어요.</p>
    <p class="help" role="status">{{ feedback }}</p>
    <form class="share-actions" method="dialog">
      <button class="button quiet" type="submit" autofocus>닫기</button>
      <button v-if="status === 'ready'" class="button primary" type="button" @click="copyLink">링크 복사</button>
      <button v-if="status === 'error'" class="button primary" type="button" @click="loadInviteLink">다시 시도</button>
    </form>
  </dialog>
</template>

<style scoped>
.invite-trigger.button.primary { min-height: 36px; white-space: nowrap; }
.share-dialog {
  width: min(440px, calc(100% - 32px));
  padding: 26px;
  border: 0;
  border-radius: 18px;
  color: var(--basalt);
  box-shadow: var(--shadow);
}
.share-dialog::backdrop { background: rgb(53 41 43 / 24%); }
.share-dialog > * + * { margin-top: 10px; }
.share-dialog > p:empty { display: none; }
.share-dialog h2 { font-size: 21px; }
.share-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
</style>
