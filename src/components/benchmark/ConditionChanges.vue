<script setup>
// 두 실행에서 결과가 달라진 조건을 카드 메모 원문과 함께 모아, 관측한 두 결과를 나란히 보여 줍니다.
import { computed } from 'vue'
import { versionAndModel } from '../../utils/benchmark'

const props = defineProps({
  runs: { type: Array, required: true },
  // collectChanges의 결과입니다.
  changes: { type: Array, required: true },
  // 조건 기록이 양쪽에 모두 있어 확인한 쌍의 수입니다.
  checked: { type: Number, required: true },
  // 일정 해시가 양쪽에 있는 쌍(compared) 중 방문 일정이 다른 쌍(differ)의 수입니다.
  visits: { type: Object, default: () => ({ compared: 0, differ: 0 }) },
  titles: { type: Object, default: () => ({}) },
})
const emit = defineEmits(['open-case'])

const KINDS = {
  '새 오류': { label: '새 오류', symbol: '✕', tone: 'regressed' },
  개선: { label: '개선', symbol: '✓', tone: 'fixed' },
  schedule: { label: '일정 반영만 다름', symbol: '◐', tone: 'schedule' },
  varies: { label: '반복마다 달라짐', symbol: '≈', tone: 'varies' },
}

const tally = computed(() => {
  const keys = kind => new Set(props.changes.filter(change => change.kind === kind)
    .map(change => `${change.scenarioId}|${change.row.key}`)).size
  const varying = new Set(props.changes
    .filter(change => change.row.results.some(result => result.varies))
    .map(change => `${change.scenarioId}|${change.row.key}`))
  return { regressed: keys('새 오류'), fixed: keys('개선'), schedule: keys('schedule'), varies: varying.size }
})

function satisfiedText(value) {
  if (value === true) return '일정 반영'
  if (value === false) return '일정 미반영'
  if (value === 'varies') return '일정 반영은 회차마다 다름'
  return ''
}

function openCase(change, repeat) {
  emit('open-case', `${change.scenarioId}/${repeat}`)
}
</script>

<template>
  <section class="changes" aria-labelledby="changes-title">
    <div class="head">
      <h3 id="changes-title">달라진 조건</h3>
      <ul v-if="checked" class="tally">
        <li class="regressed"><span aria-hidden="true">✕ </span>새 오류 <b>{{ tally.regressed }}</b>건</li>
        <li class="fixed"><span aria-hidden="true">✓ </span>개선 <b>{{ tally.fixed }}</b>건</li>
        <li class="schedule"><span aria-hidden="true">◐ </span>일정 반영만 다름 <b>{{ tally.schedule }}</b>건</li>
        <li class="varies"><span aria-hidden="true">≈ </span>반복마다 달라짐 <b>{{ tally.varies }}</b>건</li>
        <li v-if="visits.compared" class="visits">방문 일정이 다른 쌍 <b>{{ visits.differ }}</b>/{{ visits.compared }}</li>
      </ul>
    </div>
    <details class="guide">
      <summary>표시 읽는 법</summary>
      <ul>
        <li><b>개선</b>은 기준이 틀리고 후보가 맞힌 조건, <b>새 오류</b>는 기준이 맞히고 후보가 틀린 조건입니다. 기준과 후보를 바꾸면 서로 뒤바뀝니다.</li>
        <li><b>일정 반영만 다름</b>은 두 실행의 추출 결과는 같지만 최종 일정이 그 조건을 지켰는지가 다른 조건입니다.</li>
        <li><b>반복마다 달라짐</b>은 같은 실행 안에서 회차마다 결과가 달라진 조건입니다. 이런 조건이 있으면 두 실행의 차이도 회차에 따라 달라질 수 있습니다.</li>
        <li>같은 예시의 같은 조건은 한 번만 셉니다. 회차마다 결과가 다르면 개선·새 오류로 따로 세지 않고 <b>반복마다 달라짐</b> 1건으로만 셉니다. 회차별 판정은 각 회차 상세에서 확인하세요.</li>
      </ul>
    </details>
    <p v-if="tally.varies" class="caution">
      한 실행 안에서 회차마다 결과가 달라진 조건이 {{ tally.varies }}건 있습니다. 각 회차의 상세를 확인하세요.
    </p>

    <p v-if="!checked" class="empty">조건별 기록이 없는 실행이라 달라진 조건을 계산할 수 없습니다.</p>
    <p v-else-if="!changes.length" class="empty">
      확인한 {{ checked }}쌍에서 두 실행의 조건 추출과 일정 반영 결과가 같습니다.
      <template v-if="visits.differ">방문 순서나 시각이 다른 {{ visits.differ }}쌍은 아래 예시별 결과에서 확인하세요.</template>
      <template v-else>두 실행에서 모두 놓친 조건은 아래 예시별 결과에서 확인하세요.</template>
    </p>

    <ul v-else class="ledger">
      <li v-for="change in changes" :key="change.id" class="entry" :class="KINDS[change.kind].tone">
        <div class="entry-head">
          <p class="kind"><span aria-hidden="true">{{ KINDS[change.kind].symbol }}</span> {{ KINDS[change.kind].label }}</p>
          <p class="where"><b>{{ change.scenarioId }}</b> {{ titles[change.scenarioId] }}</p>
        </div>
        <blockquote class="memo">
          <p>“{{ change.row.card?.nameDesc || '메모 없음' }}”</p>
          <footer>{{ change.row.card?.placeName || '위치를 지정하지 않은 카드' }}</footer>
        </blockquote>
        <div class="reading">
          <p class="condition">
            <small>{{ change.row.required ? '정답 조건' : '정답에 없는 조건' }}</small>
            <b>{{ change.row.label }}</b>
          </p>
          <dl class="outcomes">
            <div v-for="(result, i) in change.row.results" :key="i" :class="i ? 'candidate' : 'base'">
              <dt><span class="swatch" aria-hidden="true"></span>{{ i ? '후보' : '기준' }} {{ versionAndModel(runs[i]) }}</dt>
              <dd v-if="change.kind === 'varies' && result.varies">반복마다 다름</dd>
              <dd v-else>
                <span :class="{ wrong: !result.correct }">
                  <span aria-hidden="true">{{ result.correct ? '✓' : '✕' }} </span>{{ result.label }}
                </span>
                <template v-if="change.kind !== 'varies' && satisfiedText(change.satisfied[i])">
                  · <span :class="{ emphasis: change.kind === 'schedule' }">{{ satisfiedText(change.satisfied[i]) }}</span>
                </template>
                <template v-if="change.kind !== 'varies' && result.varies"> · 반복마다 다름</template>
              </dd>
            </div>
          </dl>
          <p class="repeats">
            <span>{{ change.total }}회 중 {{ change.repeats.length }}회</span>
            <button v-for="repeat in change.repeats" :key="repeat" type="button" class="text-button"
                    @click="openCase(change, repeat)">{{ repeat }}회차 상세</button>
          </p>
        </div>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.changes { display: grid; gap: 8px; min-width: 0; }
.head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 18px; }
h3 { margin: 0; font-size: 19px; letter-spacing: -0.02em; }
.tally { display: flex; flex-wrap: wrap; gap: 2px 16px; margin: 0; padding: 0; list-style: none; font-size: 14px; font-weight: 700; }
.tally b { font-size: 17px; font-variant-numeric: tabular-nums; }
.regressed { color: var(--error); }
.fixed { color: var(--fixed, #2f7a4a); }
.schedule { color: var(--lane-candidate, #1d5c86); }
.varies, .visits { color: var(--muted); }
.guide { color: var(--muted); font-size: 12px; }
.guide summary { width: fit-content; font-weight: 700; cursor: pointer; }
.guide ul { display: grid; gap: 2px; max-width: 80ch; margin: 4px 0 0; padding-left: 18px; }
.guide b { color: var(--basalt); }
.caution { font-size: 12px; font-weight: 700; }
.empty { padding: 14px 16px; border: 1px dashed var(--line); border-radius: 12px; color: var(--muted); }

.ledger { container-type: inline-size; display: grid; gap: 10px; margin: 2px 0 0; padding: 0; list-style: none; }
.entry {
  --tone: var(--muted);
  display: grid; gap: 10px; padding: 12px 16px; border: 1px solid var(--line); border-left: 4px solid var(--tone);
  border-radius: 12px; background: var(--paper);
}
.entry.regressed { --tone: var(--error); }
.entry.fixed { --tone: var(--fixed, #2f7a4a); }
.entry.schedule { --tone: var(--lane-candidate, #1d5c86); }
.entry-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 12px; }
.kind { color: var(--tone); font-weight: 800; }
.where { color: var(--muted); font-size: 13px; }
.where b { color: var(--basalt); }

.memo {
  position: relative; margin: 0; padding: 14px 14px 10px; border-radius: 4px;
  background: var(--memo, #fff8e8); box-shadow: 0 1px 2px rgb(53 41 43 / 10%);
}
.memo::before {
  content: ''; position: absolute; top: -6px; left: 18px; width: 52px; height: 14px;
  background: rgb(255 201 51 / 75%); transform: rotate(-3deg);
}
.memo p { font-size: 16px; font-weight: 650; line-height: 1.45; overflow-wrap: anywhere; }
.memo footer { margin-top: 4px; color: var(--muted); font-size: 12px; }

.reading { display: grid; gap: 8px; min-width: 0; }
.condition { display: grid; gap: 1px; }
.condition small { color: var(--muted); font-size: 12px; }
.condition b { font-size: 15px; }
.outcomes { display: grid; grid-template-columns: fit-content(52%) minmax(0, 1fr); gap: 4px 10px; margin: 0; font-size: 13px; }
.outcomes div { display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; }
.outcomes dt { font-weight: 800; color: var(--lane-base, #6b5a55); }
.outcomes .candidate dt { color: var(--lane-candidate, #1d5c86); }
.outcomes dd { margin: 0; font-weight: 700; color: var(--basalt); }
.outcomes .wrong { color: var(--error); }
.outcomes .emphasis { text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 3px; }
.swatch {
  display: inline-block; width: 9px; height: 9px; margin-right: 6px;
  border: 2px solid currentColor; border-radius: 50%;
}
.candidate .swatch { background: currentColor; }
.repeats { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; color: var(--muted); font-size: 12px; }
.text-button {
  padding: 0; border: 0; background: none; color: var(--basalt); font-size: 13px; font-weight: 700;
  text-decoration: underline; text-underline-offset: 3px;
}

@container (min-width: 620px) {
  .entry { grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr); column-gap: 20px; }
  .entry-head { grid-column: 1 / -1; }
  .memo { align-self: start; }
}
</style>
