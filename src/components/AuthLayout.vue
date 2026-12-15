<script setup>
// 계정 화면에 공통으로 쓰는 여행 카드 배경과 폼 배치입니다.
import { onMounted, onUnmounted, ref } from 'vue'
import BrandMark from './BrandMark.vue'

const hero = ref()
// 왼쪽 영역의 크기에 맞춰 예시 카드 전체를 축소하는 비율입니다.
const scale = ref(1)
// 배경 미리보기에만 쓰이는 예시 카드와 고정 배치입니다.
const previewCards = [
  { memo: '협재 해변 노을', category: '관광지', location: '한림읍 협재리', author: '지', color: '#7c5cff', photo: 'linear-gradient(175deg,#ffd08a,#f08a6c 50%,#6b5fa8)', x: 60, y: 150, tilt: -6 },
  { memo: '성산일출봉 일출 보고 싶어', category: '관광지', location: '성산읍', author: '영', color: '#e8457c', photo: 'linear-gradient(165deg,#ffb27a,#f26b5b 55%,#4e5f9c)', x: 250, y: 90, tilt: 4 },
  { memo: '성산 바다 전망 카페, 분위기 좋을 때', category: '음식·카페', location: '성산읍', author: '지', color: '#7c5cff', photo: 'linear-gradient(170deg,#bdebe6,#3ba3b8 70%,#22708a)', x: 430, y: 200, tilt: -3 },
  { memo: '카멜리아힐 동백', category: '관광지', author: '지', color: '#7c5cff', photo: 'linear-gradient(160deg,#f0628f,#9c2246)', x: 120, y: 400, tilt: 3 },
  { memo: '공항 근처 흑돼지, 저녁에', category: '음식·카페', location: '연동', author: '상', color: '#0e8fa0', photo: 'linear-gradient(150deg,#d9824b,#7a3b2e)', x: 320, y: 370, tilt: -2 },
  { memo: '새별오름 억새 예쁜 때', category: '관광지', author: '영', color: '#e8457c', photo: 'linear-gradient(175deg,#f1e2b8,#c7b06f 55%,#6f8a5b)', x: 500, y: 450, tilt: 5 },
]

let observer
// 레이아웃 크기가 변할 때마다 카드 미리보기의 배율을 갱신합니다.
onMounted(() => {
  if (!hero.value) return
  observer = new ResizeObserver(([{ contentRect }]) => {
    scale.value = Math.min(1, contentRect.width / 700, contentRect.height / 720)
  })
  observer.observe(hero.value)
})
onUnmounted(() => observer?.disconnect())
</script>

<template>
  <div class="auth-layout">
    <div ref="hero" class="auth-hero dotted-canvas">
      <div class="auth-brand"><BrandMark /> AI 여행 캔버스</div>
      <div class="preview-layer" :style="{ '--scale': scale }" aria-hidden="true">
        <div
          v-for="card in previewCards"
          :key="card.memo"
          class="preview-card"
          :style="{ left: `${card.x}px`, top: `${card.y}px`, rotate: `${card.tilt}deg` }"
        >
          <div class="preview-photo" :style="{ background: card.photo }"><span>스크린샷</span></div>
          <div class="preview-memo">{{ card.memo }}</div>
          <div class="preview-meta">
            <strong>{{ card.category }}</strong>
            <template v-if="card.location">
              <svg width="10" height="10" viewBox="0 0 12 12">
                <path d="M6 11s4-3.6 4-6.6A4 4 0 0 0 2 4.4C2 7.4 6 11 6 11z" fill="currentColor" />
                <circle cx="6" cy="4.5" r="1.4" fill="#fff" />
              </svg>
              {{ card.location }}
            </template>
          </div>
          <span class="preview-author" :style="{ background: card.color }">{{ card.author }}</span>
        </div>
      </div>
    </div>
    <main class="auth-side">
      <div class="auth-box"><slot /></div>
    </main>
  </div>
</template>
