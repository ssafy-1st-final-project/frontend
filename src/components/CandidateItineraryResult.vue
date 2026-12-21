<script setup>
// S04에서 계산을 마친 일정 초안의 날짜별 방문과 제외 사유를 보여 줍니다.
defineProps({
  itinerary: { type: Object, required: true },
})
</script>

<template>
  <section class="itinerary-result" aria-labelledby="candidate-itinerary-title">
    <h3 id="candidate-itinerary-title">일정 초안</h3>
    <p v-if="itinerary.approximateTravel" class="help">근사 이동시간을 사용했어요.</p>
    <section v-for="day in itinerary.days" :key="day.dayNo">
      <h4>{{ day.dayNo }}일차 · {{ day.date }}</h4>
      <ol v-if="day.stops.length">
        <li v-for="stop in day.stops" :key="stop.cardId">
          <strong>{{ stop.cardSnapshot.displayName }}</strong>
          <span class="help">{{ stop.arriveAt }}–{{ stop.departAt }} · 이동 {{ stop.travelMin }}분</span>
        </li>
      </ol>
      <p v-else class="help">방문 일정이 없어요.</p>
      <p v-if="day.returnTravelMin" class="help">복귀 이동 {{ day.returnTravelMin }}분</p>
    </section>
    <section v-if="itinerary.exclusions.length">
      <h4>일정에서 빠진 후보</h4>
      <ul>
        <li v-for="item in itinerary.exclusions" :key="item.cardId">
          <strong>{{ item.cardSnapshot.displayName }}</strong>
          <span class="help">{{ item.text }}</span>
        </li>
      </ul>
    </section>
  </section>
</template>

<style scoped>
.itinerary-result { display: grid; gap: 10px; border-top: 1px solid var(--line); padding-top: 12px; }
h3, h4, p { margin: 0; }
h3 { font-size: 16px; }
h4 { font-size: 14px; }
ol, ul { margin: 4px 0; padding-inline-start: 20px; }
li { margin-block: 4px; overflow-wrap: anywhere; }
li span { display: block; }
</style>
