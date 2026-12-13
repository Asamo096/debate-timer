<template>
  <div class="space-y-4 p-4">
    <!-- 头部 -->
    <div class="flex items-center justify-between gap-2">
      <span class="chip" :style="{ background: meta.color + '26', color: meta.color }">
        {{ meta.name }}
      </span>
      <span class="font-mono text-[11px] text-slate-500">{{ node.id }}</span>
    </div>

    <!-- 基础 -->
    <div class="field-row">
      <label class="field-label">节点标签（流程内标识）</label>
      <input class="field-input" :value="node.label" @input="set('label', $event.target.value)" />
      <p class="mt-1 text-[11px] leading-relaxed text-slate-500">
        画布上显示的是下面的<b>主标题</b>（为空时才回退用这里的标签），标签主要用作流程内标识与默认主标题。
      </p>
    </div>

    <div class="field-row">
      <label class="field-label">归属</label>
      <select class="field-select" :value="attr.owner" @change="setAttr('owner', $event.target.value)">
        <option v-for="o in OWNER_OPTIONS" :key="o.value" :value="o.value">{{ o.label }}</option>
      </select>
      <p class="mt-1 text-[11px] leading-relaxed text-slate-500">
        A → 仅 ctxA 执行，B 保持原状态不变；B → 反之；A&B → 双方各自独立进入并独立预警；<br />
        <span class="text-slate-400">都不属于</span> → 公共环节：流程照常经过，但两侧计时器都不介入（不重置、不计时、不预警），
        节点内容由主持人标题页承载，适合中场休息、评委点评、主持人串场等中立环节。
      </p>
    </div>

    <!-- 开始节点：初始化 A/B 侧队名 -->
    <template v-if="node.type === 'start'">
      <div class="field-row">
        <label class="field-label">A 侧队名（正方）</label>
        <input class="field-input" :value="attr.nameA" placeholder="如：正方 / 清华大学" @input="setAttr('nameA', $event.target.value)" />
      </div>
      <div class="field-row">
        <label class="field-label">B 侧队名（反方）</label>
        <input class="field-input" :value="attr.nameB" placeholder="如：反方 / 北京大学" @input="setAttr('nameB', $event.target.value)" />
      </div>
      <div class="field-row">
        <label class="field-label">A 侧辩题（正方立场）</label>
        <textarea class="field-input h-16 resize-none" :value="attr.motionA" placeholder="如：人工智能的发展利大于弊" @input="setAttr('motionA', $event.target.value)"></textarea>
      </div>
      <div class="field-row">
        <label class="field-label">B 侧辩题（反方立场，可留空）</label>
        <textarea class="field-input h-16 resize-none" :value="attr.motionB" placeholder="如：人工智能的发展弊大于利" @input="setAttr('motionB', $event.target.value)"></textarea>
      </div>
      <p class="mb-3 text-[11px] leading-relaxed text-slate-500">
        流程走到该节点时，把队名与辩题写进运行时，替换「全局配置」里的 A/B 侧名称。
        显示位置：大屏两侧计时器面板的分区标题与本侧辩题、标题页上的对阵卡；留空的一项保持原值不变。
      </p>
    </template>

    <!-- 计时节点 -->
    <template v-if="node.type === 'timer'">
      <div class="field-row">
        <label class="field-label">A 侧时长</label>
        <TimeInput :model-value="attr.timeA" @update:model-value="setAttr('timeA', $event)" />
      </div>
      <div class="field-row">
        <label class="field-label">B 侧时长</label>
        <TimeInput :model-value="attr.timeB" @update:model-value="setAttr('timeB', $event)" />
      </div>
      <div v-if="attr.owner === 'A&B'" class="field-row rounded-md border border-brand-500/40 bg-brand-500/5 p-2">
        <label class="field-label">先手方（本环节先启动哪一侧计时）</label>
        <select class="field-select" :value="attr.startSide || 'A'" @change="setAttr('startSide', $event.target.value)">
          <option value="A">A 侧（{{ store.global.nameA }}）先开始</option>
          <option value="B">B 侧（{{ store.global.nameB }}）先开始</option>
        </select>
        <p class="mt-1 text-[11px] leading-relaxed text-slate-500">
          归属 A&amp;B 的计时环节（如质询、自由辩论）两侧都有计时：点【开始本环节】时先启动这里选的一侧，
          另一侧由【切换双方】接管，双方不会同时运行。
        </p>
      </div>
      <div class="field-row">
        <label class="field-label">预警秒数（剩余 ≤ 该值触发变色 + 音效）</label>
        <input
          class="field-input"
          type="number"
          min="0"
          :value="attr.warnSec"
          @input="setAttr('warnSec', Math.max(0, Number($event.target.value) || 0))"
        />
      </div>
      <div class="field-row">
        <Toggle :model-value="attr.enableWarnSound" label="启用预警音效" @update:model-value="setAttr('enableWarnSound', $event)" />
      </div>
    </template>

    <!-- 提示 / 标记节点文本 -->
    <div v-if="node.type === 'notice' || node.type === 'mark'" class="field-row">
      <label class="field-label">{{ node.type === 'notice' ? '提示文字' : '展示文本' }}</label>
      <textarea
        class="field-input h-20 resize-none"
        :value="attr.text"
        @input="setAttr('text', $event.target.value)"
      ></textarea>
      <p class="mt-1 text-[11px] leading-relaxed text-slate-500">
        在<b>主持人标题页</b>以大号提示块呈现（不再以大屏弹层提示）。
        <span v-if="node.type === 'notice'">到达该节点时同时播放 WebAudio 提示音。</span>
      </p>
    </div>
    <div v-if="node.type === 'notice'" class="field-row">
      <Toggle :model-value="attr.enableWarnSound" label="启用提示音效" @update:model-value="setAttr('enableWarnSound', $event)" />
    </div>
    <div v-if="node.type === 'branch'" class="field-row rounded-md border border-emerald-900/60 bg-emerald-950/20 p-2 text-[11px] leading-relaxed text-emerald-200/80">
      分支按钮文案取自<b>出边</b>的「分支名称」，按钮位置由出边归属决定：A 居左、A&amp;B 居中、B 居右。
    </div>

    <!-- 标题页 -->
    <div class="space-y-3 border-t border-ink-600 pt-4">
      <div class="text-[11px] font-semibold tracking-widest text-slate-500">主持人标题页</div>
      <div class="field-row">
        <label class="field-label">主标题</label>
        <input class="field-input" :value="attr.mainTitle" @input="setAttr('mainTitle', $event.target.value)" placeholder="默认取节点标签" />
      </div>
      <div class="field-row">
        <label class="field-label">副标题（可空，为空则不渲染）</label>
        <input class="field-input" :value="attr.subTitle" @input="setAttr('subTitle', $event.target.value)" placeholder="如：限时2分30秒" />
      </div>
      <Toggle
        :model-value="hostPageForced ? true : attr.enableHostPage"
        :disabled="hostPageForced"
        :label="hostPageForced ? '启用独立主持人标题页（该类型固定开启）' : '启用独立主持人标题页'"
        @update:model-value="setAttr('enableHostPage', $event)"
      />
      <p v-if="hostPageForced" class="text-[11px] leading-relaxed text-slate-500">
        <template v-if="node.type === 'start'">
          开始节点固定先出开场卡（对阵 + 辩题），卡上的主动作是【下一环节】，直接进入第一个计时环节 ——
          它本身没有可计的时长，所以不提供【进入计时】。
        </template>
        <template v-else-if="node.type === 'end'">
          结束节点固定启用标题页作为<b>终场卡</b>（主标题 + 副标题常驻投影），且<b>不会出现【进入计时】</b>：
          流程已终止，没有可进入的计时环节。若该节点还有出边，标题页上显示【下一环节】；
          完全无出边时只作终场卡展示。
        </template>
        <template v-else>
          {{ meta.name }}的信息统一在主持人标题页呈现，因此该开关固定开启、不可关闭。
        </template>
      </p>
    </div>

    <!-- 流转开关 -->
    <div class="space-y-2 border-t border-ink-600 pt-4">
      <div class="text-[11px] font-semibold tracking-widest text-slate-500">流转控制</div>
      <Toggle
        v-if="node.type === 'timer'"
        :model-value="attr.autoStartTimer"
        label="进入节点后自动启动计时"
        @update:model-value="setAttr('autoStartTimer', $event)"
      />
      <template v-if="node.type !== 'branch' && node.type !== 'end'">
        <Toggle
          :model-value="attr.autoNext"
          label="节点结束后自动进入下一环节"
          @update:model-value="setAttr('autoNext', $event)"
        />
        <p v-if="node.type !== 'timer' && attr.autoNext" class="text-[11px] text-slate-500">
          非计时节点勾选后，进入该节点约 2 秒自动流转到下一环节。
        </p>
      </template>
    </div>

    <!-- 操作 -->
    <div class="flex gap-2 border-t border-ink-600 pt-4">
      <button class="btn flex-1" @click="$emit('duplicate', node.id)">复制节点</button>
      <button class="btn btn-danger flex-1" @click="$emit('remove', node.id)">删除节点</button>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { NODE_TYPE_MAP, OWNER_OPTIONS, isHostPageForced } from '@/core/constants.js'
import { useProjectStore } from '@/stores/project.js'
import TimeInput from './ui/TimeInput.vue'
import Toggle from './ui/Toggle.vue'

const props = defineProps({ node: { type: Object, required: true } })
defineEmits(['remove', 'duplicate'])

const store = useProjectStore()
const attr = computed(() => props.node.attr)
const meta = computed(() => NODE_TYPE_MAP[props.node.type] || NODE_TYPE_MAP.timer)
/** 开始 / 暂停 / 提示 / 标记 / 结束节点固定启用主持人标题页 */
const hostPageForced = computed(() => isHostPageForced(props.node.type))

function set(key, value) {
  store.updateNode(props.node.id, { [key]: value })
}
function setAttr(key, value) {
  store.updateNodeAttr(props.node.id, key, value)
}
</script>
