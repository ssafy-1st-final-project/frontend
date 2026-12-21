<script setup>
// 초안과 확정본의 저장 당시 카드 정보, 날짜별 동선과 제외 사유를 보여 줍니다.
import { computed } from 'vue'

const props = defineProps({
  itinerary: { type: Object, required: true },
})

const visitCount = computed(() => props.itinerary.days.reduce((total, day) => total + day.stops.length, 0))
const totalTravel = computed(() => {
  const minutes = props.itinerary.days.reduce((total, day) => {
    const outbound = day.stops.reduce((sum, stop) => sum + stop.travelMin, 0)
    return total + outbound + day.returnTravelMin
  }, 0)
  if (minutes < 60) return `${minutes}분`
  const hours = Math.floor(minutes / 60)
  return minutes % 60 ? `${hours}시간 ${minutes % 60}분` : `${hours}시간`
})

function cardInfo({ category, placeName, displayName }) {
  return placeName && placeName !== displayName ? `${category} · ${placeName}` : category
}
</script>

<template>
  <div class="itinerary-result">
    <dl>
      <div><dt>방문</dt><dd>{{ visitCount }}곳</dd></div>
      <div><dt>제외</dt><dd>{{ itinerary.exclusions.length }}곳</dd></div>
      <div><dt>이동 합계</dt><dd>{{ totalTravel }}</dd></div>
      <div><dt>강한 제약 위반</dt><dd>{{ itinerary.score?.hard === 0 ? '0건' : '확인 불가' }}</dd></div>
    </dl>
    <p v-if="itinerary.approximateTravel" class="help">근사 이동시간을 사용했어요.</p>
    <section v-for="day in itinerary.days" :key="day.dayNo">
      <h3>{{ day.dayNo }}일차 · {{ day.date }}</h3>
      <ol v-if="day.stops.length">
        <li v-for="stop in day.stops" :key="stop.cardId">
          <span class="help">{{ stop.arriveAt }}–{{ stop.departAt }} · 이동 {{ stop.travelMin }}분</span>
          <strong>{{ stop.cardSnapshot.displayName }}</strong>
          <span class="help">{{ cardInfo(stop.cardSnapshot) }}</span>
          <span v-if="itinerary.unverifiedHoursCardIds.includes(stop.cardId)" class="help">운영시간 확인 필요</span>
        </li>
      </ol>
      <p v-else class="help">방문 일정이 없어요.</p>
      <p v-if="day.returnTravelMin" class="help">복귀 이동 {{ day.returnTravelMin }}분</p>
    </section>
    <section v-if="itinerary.exclusions.length">
      <h3>일정에서 빠진 후보</h3>
      <ul>
        <li v-for="item in itinerary.exclusions" :key="item.cardId">
          <strong>{{ item.cardSnapshot.displayName }}</strong>
          <span class="help">{{ cardInfo(item.cardSnapshot) }}</span>
          <span class="help">{{ item.text }}</span>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.itinerary-result { display: grid; gap: 14px; overflow-wrap: anywhere; }
h3, p, dl, dd, ol, ul { margin: 0; }
h3 { font-size: 14px; }
dl { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; padding: 12px; background: var(--sky); border-radius: 12px; }
dt { font-size: 12px; color: var(--muted); }
dd { font-size: 16px; font-weight: 700; }
section { display: grid; gap: 6px; }
ol, ul { display: grid; gap: 10px; padding: 0; list-style: none; }
li { display: grid; gap: 2px; font-size: 14px; border-left: 2px solid var(--line); padding-left: 10px; }
li strong { white-space: pre-wrap; }
</style>
