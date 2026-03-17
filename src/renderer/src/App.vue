<template>
  <main class="app-shell">
    <section class="hero">
      <p class="hero__eyebrow">Electron Workspace</p>
      <h1>爬虫代码生成工作台</h1>
      <p class="hero__summary">
        从 `.docx/.xlsx` 导入需求，自动抽取字段，生成更贴近现有 `spiderFunc` 风格的代码，并在写入
        `frontend_monkey` 前先看 diff。
      </p>
      <div class="hero__meta">
        <span>frontend_monkey：</span>
        <strong>{{ appContext?.frontendMonkeyRoot ?? '未自动发现，仅可预览' }}</strong>
      </div>
    </section>

    <div class="app-grid">
      <SectionCard
        eyebrow="Import"
        title="需求导入"
        description="先导入 Word 或 Excel，再把抽取结果自动回填到生成表单。"
      >
        <div class="action-row">
          <button class="primary-button" type="button" :disabled="importing" @click="importDocument()">
            {{ importing ? '导入中...' : '选择 .docx / .xlsx' }}
          </button>
          <input v-model="form.docPath" placeholder="/path/to/requirement.docx" />
        </div>

        <div v-if="imported" class="result-stack">
          <div class="rule-panel">
            <p class="profile-name">自动抽取</p>
            <p class="profile-summary">来源类型：{{ imported.extraction.sourceType }}</p>
            <div class="tag-list">
              <span v-for="item in imported.extraction.summaryLines" :key="item" class="tag">{{ item }}</span>
            </div>
          </div>

          <div v-if="imported.extraction.warnings.length" class="warning-block">
            <h3>抽取提醒</h3>
            <ul>
              <li v-for="item in imported.extraction.warnings" :key="item">{{ item }}</li>
            </ul>
          </div>

          <div v-if="imported.extraction.tasks.length" class="hint-block">
            <h3>识别到的任务</h3>
            <div class="task-list">
              <button
                v-for="task in imported.extraction.tasks"
                :key="task.id"
                class="task-chip"
                :class="{ 'task-chip--active': selectedTask?.id === task.id }"
                type="button"
                @click="selectTask(task.id)"
              >
                {{ task.title }}
              </button>
            </div>
          </div>
        </div>
      </SectionCard>

      <SectionCard
        eyebrow="Generate"
        title="生成配置"
        description="可以在自动回填基础上微调字段、接口和写入位置。"
      >
        <form class="form-grid" @submit.prevent="submit">
          <label>
            <span>平台</span>
            <select v-model="form.platformId">
              <option value="PHDJS">PHDJS / 江苏</option>
              <option value="PHBSD">PHBSD / 山东</option>
              <option value="PHZJX">PHZJX / 江西</option>
            </select>
          </label>

          <label>
            <span>目标 bucket</span>
            <select v-model="form.targetBucket">
              <option value="dailyDataOptions">dailyDataOptions</option>
              <option value="monthlyDataOptions">monthlyDataOptions</option>
              <option value="yearlyDataOptions">yearlyDataOptions</option>
              <option value="realTimeDataOptions">realTimeDataOptions</option>
              <option value="privateDailyDataOptions">privateDailyDataOptions</option>
              <option value="privateMonthlyDataOptions">privateMonthlyDataOptions</option>
              <option value="privateGenerationDailyDataOptions">privateGenerationDailyDataOptions</option>
              <option value="privateConsumptionDailyDataOptions">privateConsumptionDailyDataOptions</option>
            </select>
          </label>

          <label>
            <span>功能名称</span>
            <input v-model="form.featureName" placeholder="例如：日前出清结果" />
          </label>

          <label>
            <span>生成预设</span>
            <input v-model="form.generatorPreset" readonly />
          </label>

          <label>
            <span>模板类型</span>
            <input v-model="form.templateKind" readonly />
          </label>

          <label>
            <span>日期范围</span>
            <input v-model="form.dateRangeHint" placeholder="例如：[-7, 1]" />
          </label>

          <label class="form-grid__full">
            <span>菜单路径</span>
            <input v-model="form.menuPath" placeholder="例如：信息披露 / 市场信息 / 日前出清结果" />
          </label>

          <label>
            <span>请求方法</span>
            <select v-model="form.requestMethod">
              <option value="GET">GET</option>
              <option value="POST">POST</option>
              <option value="PUT">PUT</option>
              <option value="DELETE">DELETE</option>
            </select>
          </label>

          <label>
            <span>请求路径</span>
            <input v-model="form.requestUrl" placeholder="/api/path" />
          </label>

          <label class="form-grid__full">
            <span>业务含义</span>
            <input v-model="form.businessMeaning" placeholder="例如：每月月中更新 M-1 月的省内现货月度结算数据" />
          </label>

          <label>
            <span>更新频率</span>
            <input v-model="form.frequencyText" placeholder="例如：每月月中更新 M-1 月的数据" />
          </label>

          <label>
            <span>维度</span>
            <input v-model="form.dimensionText" placeholder="例如：日 / 48点 / 月" />
          </label>

          <label class="form-grid__full">
            <span>输出字段</span>
            <textarea
              :value="form.outputFields.join('\n')"
              rows="5"
              placeholder="每行一个字段名"
              @input="updateOutputFields(($event.target as HTMLTextAreaElement).value)"
            />
          </label>

          <label class="form-grid__full">
            <span>响应字段提示</span>
            <textarea
              :value="form.responseFieldHints.join('\n')"
              rows="4"
              placeholder="每行一个响应字段 key，例如 datatime / zdl"
              @input="updateResponseHints(($event.target as HTMLTextAreaElement).value)"
            />
          </label>

          <label class="form-grid__full">
            <span>规则备注</span>
            <textarea :value="form.notes.join('\n')" rows="3" readonly />
          </label>

          <label class="form-grid__full">
            <span>需求原文</span>
            <textarea v-model="form.requirementText" rows="8" placeholder="导入后会自动带入，也可以手工补充。" />
          </label>

          <div class="action-row action-row--wide">
            <button class="primary-button" type="submit" :disabled="loading || !form.docPath">
              {{ loading ? '生成中...' : '生成代码草稿' }}
            </button>
            <button class="secondary-button" type="button" :disabled="previewingWrite || !form.docPath" @click="previewDiff">
              {{ previewingWrite ? '比对中...' : '预览写入 diff' }}
            </button>
            <button class="secondary-button" type="button" :disabled="writing || !writePreview?.canWrite" @click="applyWrite">
              {{ writing ? '写入中...' : '确认写入 frontend_monkey' }}
            </button>
          </div>
        </form>
      </SectionCard>

      <SectionCard
        eyebrow="Profile"
        title="平台规则"
        description="这里展示当前平台的生成重点，帮助你判断模板是否落对了风格。"
      >
        <div class="rule-panel">
          <p class="profile-name">{{ activeProfile?.name }}</p>
          <p class="profile-summary">{{ activeProfile?.summary }}</p>
          <div class="tag-list">
            <span v-for="item in activeProfile?.menuDiscovery" :key="item" class="tag">{{ item }}</span>
          </div>
        </div>
      </SectionCard>

      <SectionCard
        eyebrow="Preview"
        title="生成结果"
        description="预览 spider 文件与自动注册片段。"
      >
        <div v-if="!result" class="empty-state">还没有生成结果。导入需求后点一次“生成代码草稿”。</div>

        <div v-else class="result-stack">
          <div class="result-meta">
            <p>目标平台：{{ result.profile.name }}</p>
            <p>目标目录：{{ result.profile.provinceDir }}</p>
            <p>目标 bucket：{{ result.registration.optionBucket }}</p>
            <p>生成预设：{{ form.generatorPreset }}</p>
          </div>

          <div v-if="result.analysis.warnings.length" class="warning-block">
            <h3>生成提醒</h3>
            <ul>
              <li v-for="item in result.analysis.warnings" :key="item">{{ item }}</li>
            </ul>
          </div>

          <div class="hint-block">
            <h3>提取到的需求提示</h3>
            <ul>
              <li v-for="item in result.analysis.extractedHints" :key="item">{{ item }}</li>
            </ul>
          </div>

          <article v-for="artifact in result.artifacts" :key="artifact.path" class="artifact-card">
            <div class="artifact-card__header">
              <div>
                <h3>{{ artifact.path }}</h3>
                <p>{{ artifact.description }}</p>
              </div>
            </div>
            <pre>{{ artifact.content }}</pre>
          </article>
        </div>
      </SectionCard>

      <SectionCard
        eyebrow="Diff"
        title="写入确认"
        description="先看 diff，再决定是否真正写入同级 frontend_monkey。"
      >
        <div v-if="error" class="error-banner">{{ error }}</div>
        <div v-if="!writePreview" class="empty-state">还没有 diff 预览。先点一次“预览写入 diff”。</div>
        <div v-else class="result-stack">
          <div class="result-meta">
            <p>目标根目录：{{ writePreview.frontendMonkeyRoot ?? '未找到' }}</p>
            <p>可写入：{{ writePreview.canWrite ? '是' : '否' }}</p>
          </div>

          <div v-if="writePreview.warnings.length" class="warning-block">
            <h3>写入提醒</h3>
            <ul>
              <li v-for="item in writePreview.warnings" :key="item">{{ item }}</li>
            </ul>
          </div>

          <article v-for="diff in writePreview.diffs" :key="diff.path" class="artifact-card">
            <div class="artifact-card__header">
              <div>
                <h3>{{ diff.relativePath }}</h3>
                <p>{{ diff.kind === 'create' ? '新建文件' : '更新文件' }}</p>
              </div>
            </div>
            <pre>{{ diff.diff }}</pre>
          </article>

          <div v-if="writeResult" class="success-block">
            已写入 {{ writeResult.writtenFiles.length }} 个文件到 {{ writeResult.frontendMonkeyRoot }}
          </div>
        </div>
      </SectionCard>
    </div>
  </main>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import SectionCard from './components/SectionCard.vue';
import { useGenerator } from './composables/useGenerator';
import { platformProfiles } from '@generator/platforms/profiles';

const {
  appContext,
  form,
  loading,
  importing,
  previewingWrite,
  writing,
  result,
  imported,
  selectedTask,
  writePreview,
  writeResult,
  error,
  submit,
  importDocument,
  selectTask,
  previewDiff,
  applyWrite,
  updateOutputFields,
  updateResponseHints,
} = useGenerator();

const activeProfile = computed(() => platformProfiles.find((item) => item.id === form.platformId));
</script>
