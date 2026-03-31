<template>
  <main class="workbench">
    <header class="workbench__topbar">
      <div class="brand-lockup">
        <h1>Crawler Studio</h1>
        <p>{{ appContext?.frontendMonkeyRoot ?? '未发现 frontend_monkey' }}</p>
      </div>

      <div class="topbar-strip">
        <div class="topbar-pill">
          <span>平台</span>
          <strong>{{ activePlatformName }}</strong>
        </div>
        <div class="topbar-pill">
          <span>任务</span>
          <strong>{{ selectedTask?.featureName || '未选择' }}</strong>
        </div>
        <div class="topbar-status" :class="`topbar-status--${statusTone}`">
          <span>{{ statusMessage }}</span>
        </div>
      </div>
    </header>

    <section class="workbench__body">
      <!-- ════ Left: Nav + Task list ════ -->
      <aside class="pane pane--nav">
        <div class="pane__section pane__section--fixed">
          <div class="section-heading">
            <div>
              <p class="section-kicker">Workspace</p>
              <h2>任务导航</h2>
            </div>
          </div>

          <label class="field">
            <span>所属平台</span>
            <select v-model="form.platformId">
              <template v-if="platformOptions.length">
                <option v-for="opt in platformOptions" :key="opt.value" :value="opt.value">
                  {{ opt.label }}
                </option>
              </template>
              <option v-else :value="form.platformId">
                {{ form.platformId || '请先同步市场' }}
              </option>
            </select>
          </label>

          <div class="import-row">
            <button class="primary-button" type="button" :disabled="importing" @click="importDocument()">
              {{ importing ? '导入中...' : '导入文档' }}
            </button>
            <input v-model="form.docPath" placeholder="选择 .docx / .xlsx" readonly />
          </div>

          <div class="workspace-snapshot">
            <div class="workspace-snapshot__item">
              <span>任务数</span>
              <strong>{{ imported?.extraction.tasks.length ?? 0 }}</strong>
            </div>
            <div class="workspace-snapshot__item">
              <span>当前定位</span>
              <strong>{{ currentTaskPosition ? `${currentTaskPosition}/${filteredTasks.length}` : '—' }}</strong>
            </div>
          </div>
        </div>

        <div class="pane__section pane__section--grow pane__section--navlist">
          <div class="pane-stack">
            <div class="section-heading section-heading--compact">
              <div>
                <h2>{{ taskSummary }}</h2>
              </div>
              <strong v-if="currentTaskPosition && filteredTasks.length" class="counter">{{ currentTaskPosition }}/{{ filteredTasks.length }}</strong>
            </div>
            <input v-model="taskQuery" class="task-search" placeholder="搜索任务..." />

            <div v-if="filteredTasks.length" class="batch-bar">
              <label class="batch-bar__check">
                <input type="checkbox" :checked="isAllTasksChecked" @change="toggleAllTasks" />
                <span>全选</span>
              </label>
              <span v-if="checkedTaskCount" class="batch-bar__count">已选 {{ checkedTaskCount }}</span>
              <div class="batch-bar__actions">
                <template v-if="batchRunning">
                  <div class="batch-bar__progress">
                    <div class="batch-bar__fill" :style="{ width: `${((batchProgress.completed + batchProgress.failed) / batchProgress.total) * 100}%` }"></div>
                  </div>
                  <span class="batch-bar__status">{{ batchProgress.currentIndex }}/{{ batchProgress.total }}</span>
                  <button class="secondary-button" type="button" @click="cancelBatch">取消</button>
                </template>
                <button
                  v-else-if="checkedTaskCount"
                  class="primary-button"
                  type="button"
                  :disabled="!loginForm.username"
                  @click="runBatch"
                >
                  批量执行 ({{ checkedTaskCount }})
                </button>
              </div>
            </div>
          </div>

          <div class="task-scroll">
            <button
              v-for="(task, index) in filteredTasks"
              :key="task.id"
              class="task-item"
              :class="{
                'task-item--active': selectedTask?.id === task.id,
                'task-item--running': batchRunning && batchProgress.currentTaskName === task.featureName && !batchResults[task.id],
              }"
              type="button"
              @click="selectTask(task.id)"
            >
              <div class="task-item__top">
                <input
                  type="checkbox"
                  class="task-check"
                  :checked="checkedTaskIds.has(task.id)"
                  @click.stop="toggleTaskCheck(task.id)"
                />
                <span class="task-item__index">{{ index + 1 }}</span>
                <span v-if="batchResults[task.id]?.status === 'success'" class="task-badge task-badge--success" title="成功">&#10003;</span>
                <span v-else-if="batchResults[task.id]?.status === 'error'" class="task-badge task-badge--error" title="失败">&#10007;</span>
                <div class="task-item__capsules">
                  <span class="task-item__bucket">{{ task.recommendedBucket.replace('DataOptions', '').replace('private', 'P/') }}</span>
                  <span class="task-item__type">{{ task.templateKind }}</span>
                </div>
              </div>
              <strong>{{ task.featureName }}</strong>
              <small>{{ task.menuPath }}</small>
              <div class="task-item__meta">
                <span>{{ task.frequencyText || '—' }}</span>
                <span>{{ task.outputFields.length }} 字段</span>
              </div>
            </button>

            <div v-if="!filteredTasks.length" class="empty-block">
              {{ imported ? '无匹配任务' : '导入文档后显示任务列表' }}
            </div>
          </div>
        </div>
      </aside>

      <!-- ════ Center: Editor + Output ════ -->
      <section class="pane pane--main">
        <div class="pane__section pane__section--fixed">
          <div class="section-heading">
            <div>
              <p class="section-kicker">Current Task</p>
              <h2>{{ selectedTask?.featureName || form.featureName || '未选择任务' }}</h2>
              <p>{{ selectedTask?.menuPath || form.menuPath || '' }}</p>
            </div>
            <div class="chip-row">
              <span class="info-chip">{{ form.templateKind }}</span>
              <span class="info-chip">{{ form.targetBucket }}</span>
              <span v-if="result" class="info-chip">{{ result.registration.exportName }}</span>
            </div>
          </div>

          <div class="focus-ribbon">
            <div class="focus-ribbon__slot">
              <span>业务含义</span>
              <strong>{{ form.businessMeaning || '—' }}</strong>
            </div>
            <div class="focus-ribbon__slot">
              <span>更新频率</span>
              <strong>{{ form.frequencyText || '—' }}</strong>
            </div>
            <div class="focus-ribbon__slot">
              <span>维度</span>
              <strong>{{ form.dimensionText || '—' }}</strong>
            </div>
          </div>
        </div>

        <div class="pane__section pane__section--grow pane__section--split">
          <section class="workspace-panel">
            <div class="section-heading section-heading--compact">
              <div>
                <p class="section-kicker">Editor</p>
                <h2>生成配置</h2>
              </div>
              <div class="toolbar">
                <button class="primary-button" type="button" :disabled="loading || !form.docPath" @click="submit">
                  {{ loading ? '生成中...' : '生成草稿' }}
                </button>
                <button class="secondary-button" type="button" :disabled="previewingWrite || !form.docPath" @click="previewDiff">
                  {{ previewingWrite ? '比对中...' : '预览 diff' }}
                </button>
              </div>
            </div>

            <form class="editor-grid" @submit.prevent="submit">
              <div v-if="probeAutoFill?.applied" class="notice notice--success field--full">
                <strong>接口已回填</strong>
                <p>{{ probeAutoFill.requestMethod }} {{ probeAutoFill.requestUrl }}</p>
              </div>

              <label class="field">
                <span>功能名称</span>
                <input v-model="form.featureName" placeholder="例如：日前出清结果" />
              </label>

              <label class="field">
                <span>日期范围</span>
                <input v-model="form.dateRangeHint" placeholder="[-7, 1]" />
              </label>

              <label class="field field--full">
                <span>菜单路径</span>
                <input v-model="form.menuPath" placeholder="披露中心 / 电网运行 / ..." />
              </label>

              <label class="field">
                <span>请求方法</span>
                <select v-model="form.requestMethod">
                  <option value="GET">GET</option>
                  <option value="POST">POST</option>
                </select>
              </label>

              <label class="field">
                <span>请求路径</span>
                <input v-model="form.requestUrl" placeholder="/api/path" />
              </label>

              <label class="field field--full">
                <span>业务含义</span>
                <input v-model="form.businessMeaning" placeholder="一句话描述业务背景" />
              </label>

              <label class="field">
                <span>更新频率</span>
                <input v-model="form.frequencyText" placeholder="日 / 月 / 实时" />
              </label>

              <label class="field">
                <span>维度</span>
                <input v-model="form.dimensionText" placeholder="日 / 96点 / 月" />
              </label>

              <label class="field field--full">
                <span>输出字段</span>
                <textarea
                  :value="form.outputFields.join('\n')"
                  rows="4"
                  placeholder="每行一个字段名"
                  @input="updateOutputFields(($event.target as HTMLTextAreaElement).value)"
                />
              </label>

              <label class="field field--full">
                <span>响应字段提示</span>
                <textarea
                  :value="form.responseFieldHints.join('\n')"
                  rows="3"
                  placeholder="每行一个字段 key"
                  @input="updateResponseHints(($event.target as HTMLTextAreaElement).value)"
                />
              </label>

              <label class="field field--full">
                <span>需求原文</span>
                <textarea v-model="form.requirementText" rows="5" placeholder="导入后自动带入" />
              </label>
            </form>
          </section>

          <section class="workspace-panel">
            <div class="section-heading section-heading--compact">
              <div>
                <p class="section-kicker">Output</p>
                <h2>生成结果</h2>
              </div>
            </div>

            <div v-if="!result" class="output-scroll">
              <div class="empty-block">完成生成或接口分析后显示代码草稿</div>
            </div>

            <div v-else class="output-scroll">
              <div class="chip-row">
                <span class="info-chip">{{ result.profile.provinceDir }}</span>
                <span class="info-chip">{{ result.registration.optionBucket }}</span>
                <span class="info-chip">{{ result.registration.exportName }}</span>
              </div>

              <div v-if="result.analysis.warnings.length" class="notice notice--warning">
                <strong>提醒</strong>
                <ul>
                  <li v-for="item in result.analysis.warnings" :key="item">{{ item }}</li>
                </ul>
              </div>

              <details v-for="artifact in result.artifacts" :key="artifact.path" class="result-fold" :open="artifact.kind === 'spider'">
                <summary>
                  <div>
                    <strong>{{ artifact.path }}</strong>
                    <small>{{ artifact.description }}</small>
                  </div>
                </summary>
                <pre>{{ artifact.content }}</pre>
              </details>
            </div>
          </section>
        </div>
      </section>

      <!-- ════ Right: Platform access + Write + Activity ════ -->
      <aside class="pane pane--ops">
        <div class="pane__section pane__section--fixed">
          <div class="section-heading section-heading--compact">
            <div>
              <p class="section-kicker">Access</p>
              <h2>平台接入</h2>
            </div>
            <button class="secondary-button" type="button" :disabled="loadingMarkets" @click="loadMarketDirectory()">
              {{ loadingMarkets ? '同步中...' : '同步市场' }}
            </button>
          </div>

          <div class="field-grid">
            <label class="field">
              <span>Lumin 账号</span>
              <input v-model="loginForm.luminUser" autocomplete="username" />
            </label>
            <label class="field">
              <span>Lumin 密码</span>
              <input v-model="loginForm.luminPass" type="password" autocomplete="current-password" />
            </label>
          </div>

          <div v-if="marketDirectoryError" class="notice notice--warning">{{ marketDirectoryError }}</div>

          <div class="field-grid">
            <label class="field">
              <span>交易市场</span>
              <select v-model="loginForm.marketId" :disabled="!availableMarkets.length" @change="handleMarketChange(loginForm.marketId)">
                <option value="" disabled>{{ availableMarkets.length ? '选择市场' : '先同步' }}</option>
                <option v-for="market in availableMarkets" :key="market.value" :value="market.value">
                  {{ market.label }} · {{ market.accountCount }}
                </option>
              </select>
            </label>
            <label class="field">
              <span>平台用户</span>
              <select v-model="loginForm.username" :disabled="!availableUsernames.length">
                <option value="" disabled>{{ availableUsernames.length ? '选择用户' : '—' }}</option>
                <option v-for="username in availableUsernames" :key="username.value" :value="username.value">
                  {{ username.label }}
                </option>
              </select>
            </label>
          </div>

          <div class="field-grid">
            <label class="field">
              <span>平台网址</span>
              <input v-model="loginForm.platformUrl" placeholder="自动带入" />
            </label>
            <label class="field">
              <span>菜单路径</span>
              <input v-model="loginForm.menuPath" placeholder="随任务同步" />
            </label>
          </div>

          <div class="toolbar toolbar--stack">
            <button class="primary-button" type="button" :disabled="loggingIn || autoGenerating || !loginForm.username" @click="loginPlatform">
              {{ loggingIn || autoGenerating ? '分析中...' : '分析接口并生成' }}
            </button>
            <button v-if="loggingIn || autoGenerating" class="secondary-button" type="button" @click="cancelLogin">
              取消
            </button>
          </div>

          <div class="steps">
            <span v-for="item in loginSteps" :key="item.key" class="step" :class="`step--${item.status}`">{{ item.label }}</span>
          </div>
        </div>

        <div class="pane__section pane__section--grow">
          <div class="section-heading section-heading--compact" style="padding: 10px 12px; border-bottom: 1px solid var(--line);">
            <div>
              <p class="section-kicker">Write & Log</p>
              <h2>写入与日志</h2>
            </div>
            <button class="secondary-button" type="button" :disabled="writing || !writePreview?.canWrite" @click="applyWrite">
              {{ writing ? '写入中...' : '确认写入' }}
            </button>
          </div>

          <div class="ops-scroll">
            <div v-if="error" class="notice notice--warning">
              <strong>错误</strong>
              <p>{{ error }}</p>
            </div>

            <div v-if="loginResult?.suggestedTrace" class="notice notice--success">
              <strong>推荐接口</strong>
              <p>{{ loginResult.suggestedTrace.method }} {{ loginResult.suggestedTrace.url }}</p>
            </div>

            <details v-for="diff in writePreview?.diffs ?? []" :key="diff.path" class="result-fold">
              <summary>
                <div>
                  <strong>{{ diff.relativePath }}</strong>
                  <small>{{ diff.kind === 'create' ? '新建' : '更新' }}</small>
                </div>
              </summary>
              <pre>{{ diff.diff }}</pre>
            </details>

            <div v-if="writeResult" class="notice notice--success">
              已写入 {{ writeResult.writtenFiles.length }} 个文件
            </div>

            <ul class="activity-list">
              <li v-for="item in activityLog" :key="item.id" class="activity-item" :class="`activity-item--${item.tone}`">
                <span>{{ item.at }}</span>
                <strong>{{ item.text }}</strong>
              </li>
            </ul>
          </div>
        </div>
      </aside>
    </section>
  </main>
</template>

<script setup lang="ts">
import { useGenerator } from './composables/useGenerator';

const {
  appContext,
  form,
  loginForm,
  loading,
  importing,
  previewingWrite,
  writing,
  loggingIn,
  autoGenerating,
  loadingMarkets,
  marketDirectoryError,
  platformOptions,
  activePlatformName,
  availableMarkets,
  availableUsernames,
  taskQuery,
  filteredTasks,
  currentTaskPosition,
  taskSummary,
  result,
  imported,
  selectedTask,
  writePreview,
  writeResult,
  loginResult,
  error,
  statusMessage,
  statusTone,
  activityLog,
  probeAutoFill,
  loginSteps,
  checkedTaskIds,
  checkedTaskCount,
  isAllTasksChecked,
  batchRunning,
  batchProgress,
  batchResults,
  submit,
  importDocument,
  selectTask,
  toggleTaskCheck,
  toggleAllTasks,
  runBatch,
  cancelBatch,
  previewDiff,
  applyWrite,
  loginPlatform,
  cancelLogin,
  loadMarketDirectory,
  handleMarketChange,
  updateOutputFields,
  updateResponseHints,
} = useGenerator();
</script>
