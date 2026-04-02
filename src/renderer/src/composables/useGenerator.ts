import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { getPlatformWorkspaceConfig } from '@shared/platformWorkspace';
import type {
  AppContext,
  GenerationInput,
  GenerationResult,
  ImportResult,
  LuminMarketDirectory,
  LuminProxyAccount,
  PlatformLoginInput,
  PlatformLoginProgress,
  PlatformLoginResult,
  PlatformId,
  RequirementTask,
  WritePlanApplyResult,
} from '@shared/types';

const initialForm: GenerationInput = {
  docPath: '',
  platformId: 'PHZJX',
  selectedTaskId: undefined,
  templateKind: 'csv',
  featureName: '',
  menuPath: '',
  businessMeaning: '',
  frequencyText: '',
  dimensionText: '',
  requirementText: '',
  outputFields: [],
  requestMethod: 'POST',
  requestUrl: '',
  responseRowsPath: '',
  responseFieldHints: [],
  targetBucket: 'dailyDataOptions',
  dateRangeHint: '[-7, 1]',
  notes: [],
  generatorPreset: 'generic',
  capturedRequestData: undefined,
};

const LOGIN_FORM_STORAGE_KEY = 'crawler-studio.login-form';
const AUTO_WRITE_STORAGE_KEY = 'crawler-studio.auto-write';
const accountTypeMap: Record<number, string> = {
  0: '用电侧',
  1: '发电侧',
};

type StatusTone = 'idle' | 'working' | 'success' | 'error';

type UiLogItem = {
  id: number;
  tone: Exclude<StatusTone, 'idle'>;
  text: string;
  at: string;
};

type StepItem = {
  key: Exclude<PlatformLoginProgress['step'], 'log' | 'error'>;
  label: string;
  status: 'pending' | 'working' | 'done' | 'error';
};

type ProbeAutoFillSummary = {
  applied: boolean;
  taskTitle: string;
  requestMethod: string;
  requestUrl: string;
  responseFieldHints: string[];
};

type BatchTaskResult = {
  status: 'success' | 'error';
  generation?: GenerationResult;
  error?: string;
};

type PlatformOption = {
  label: string;
  value: string;
};

type MarketOption = {
  label: string;
  value: string;
  accountCount: number;
  marketUrl: string;
  marketHost: string;
};

type UsernameOption = {
  label: string;
  value: string;
  accountName: string;
};

function getAccountKey(market: LuminMarketDirectory, account: LuminProxyAccount) {
  if (market.marketId === 'PSGCC' && account.sourceMarketId) {
    return `${account.sourceMarketId}_${account.account}`;
  }
  return account.account;
}

function getPlatformUrlFromMarket(market?: LuminMarketDirectory | null) {
  if (!market) {
    return '';
  }
  const host = market.marketUrl || market.marketHost;
  if (!host) {
    return '';
  }
  return host.startsWith('http') ? host : `https://${host}`;
}

function matchesPlatform(platformId: PlatformId, marketId: string) {
  return getPlatformWorkspaceConfig(platformId).marketAliases.includes(marketId);
}

function applySuggestedInput(form: GenerationInput, imported: ImportResult) {
  form.docPath = imported.suggestedInput.docPath ?? form.docPath;
  form.selectedTaskId = imported.suggestedInput.selectedTaskId;
  form.templateKind = imported.suggestedInput.templateKind ?? form.templateKind;
  form.featureName = imported.suggestedInput.featureName ?? form.featureName;
  form.menuPath = imported.suggestedInput.menuPath ?? form.menuPath;
  form.businessMeaning = imported.suggestedInput.businessMeaning ?? form.businessMeaning;
  form.frequencyText = imported.suggestedInput.frequencyText ?? form.frequencyText;
  form.dimensionText = imported.suggestedInput.dimensionText ?? form.dimensionText;
  form.requirementText = imported.suggestedInput.requirementText ?? form.requirementText;
  form.outputFields = imported.suggestedInput.outputFields ?? form.outputFields;
  form.requestMethod = imported.suggestedInput.requestMethod ?? form.requestMethod;
  form.requestUrl = imported.suggestedInput.requestUrl ?? form.requestUrl;
  form.responseRowsPath = imported.suggestedInput.responseRowsPath ?? form.responseRowsPath;
  form.responseFieldHints = imported.suggestedInput.responseFieldHints ?? form.responseFieldHints;
  form.targetBucket = imported.suggestedInput.targetBucket ?? form.targetBucket;
  form.dateRangeHint = imported.suggestedInput.dateRangeHint ?? form.dateRangeHint;
  form.notes = imported.suggestedInput.notes ?? form.notes;
  form.generatorPreset = imported.suggestedInput.generatorPreset ?? form.generatorPreset;
}

function syncFormWithGeneratedInput(form: GenerationInput, nextInput: GenerationInput) {
  form.docPath = nextInput.docPath;
  form.platformId = nextInput.platformId;
  form.selectedTaskId = nextInput.selectedTaskId;
  form.templateKind = nextInput.templateKind;
  form.featureName = nextInput.featureName;
  form.menuPath = nextInput.menuPath;
  form.businessMeaning = nextInput.businessMeaning;
  form.frequencyText = nextInput.frequencyText;
  form.dimensionText = nextInput.dimensionText;
  form.requirementText = nextInput.requirementText;
  form.outputFields = [...nextInput.outputFields];
  form.requestMethod = nextInput.requestMethod;
  form.requestUrl = nextInput.requestUrl;
  form.responseRowsPath = nextInput.responseRowsPath;
  form.responseFieldHints = [...nextInput.responseFieldHints];
  form.targetBucket = nextInput.targetBucket;
  form.dateRangeHint = nextInput.dateRangeHint;
  form.notes = [...nextInput.notes];
  form.generatorPreset = nextInput.generatorPreset;
  form.capturedRequestData = nextInput.capturedRequestData ? { ...nextInput.capturedRequestData } : undefined;
}

function applyTaskToForm(form: GenerationInput, task: RequirementTask) {
  form.selectedTaskId = task.id;
  form.templateKind = task.templateKind;
  form.featureName = task.featureName;
  form.menuPath = task.menuPath;
  form.businessMeaning = task.businessMeaning ?? '';
  form.frequencyText = task.frequencyText ?? '';
  form.dimensionText = task.dimensionText ?? '';
  form.outputFields = task.outputFields;
  form.requestMethod = task.requestMethod ?? 'POST';
  form.requestUrl = task.requestUrl ?? '';
  form.responseRowsPath = '';
  form.responseFieldHints = task.responseFieldHints;
  form.targetBucket = task.recommendedBucket;
  form.dateRangeHint = task.dateRangeHint;
  form.notes = task.notes;
  form.generatorPreset = task.generatorPreset;
  form.capturedRequestData = undefined;
}

function toPayload(form: GenerationInput): GenerationInput {
  return {
    docPath: form.docPath,
    platformId: form.platformId,
    selectedTaskId: form.selectedTaskId,
    templateKind: form.templateKind,
    featureName: form.featureName,
    menuPath: form.menuPath,
    businessMeaning: form.businessMeaning,
    frequencyText: form.frequencyText,
    dimensionText: form.dimensionText,
    requirementText: form.requirementText,
    outputFields: [...form.outputFields],
    requestMethod: form.requestMethod,
    requestUrl: form.requestUrl,
    responseRowsPath: form.responseRowsPath,
    responseFieldHints: [...form.responseFieldHints],
    targetBucket: form.targetBucket,
    dateRangeHint: form.dateRangeHint,
    notes: [...form.notes],
    generatorPreset: form.generatorPreset,
    capturedRequestData: form.capturedRequestData ? { ...form.capturedRequestData } : undefined,
  };
}

export function useGenerator() {
  const form = reactive<GenerationInput>({ ...initialForm });
  const loginForm = reactive<PlatformLoginInput>({
    platformUrl: 'https://pmos.jx.sgcc.com.cn',
    marketId: 'PHZJX',
    username: 'jxdh01183',
    luminUser: 'lumin_wk',
    luminPass: 'lumin@2025',
    menuPath: '',
  });
  const loading = ref(false);
  const importing = ref(false);
  const writing = ref(false);
  const loggingIn = ref(false);
  const autoGenerating = ref(false);
  const autoWrite = ref(window.localStorage.getItem(AUTO_WRITE_STORAGE_KEY) === '1');
  const loadingMarkets = ref(false);
  const result = ref<GenerationResult | null>(null);
  const imported = ref<ImportResult | null>(null);
  const selectedTask = ref<RequirementTask | null>(null);
  const writeResult = ref<WritePlanApplyResult | null>(null);
  const loginResult = ref<PlatformLoginResult | null>(null);
  const appContext = ref<AppContext | null>(null);
  const marketDirectory = ref<LuminMarketDirectory[]>([]);
  const marketDirectoryLoadedAt = ref('');
  const marketDirectoryError = ref('');
  const taskQuery = ref('');
  const error = ref('');
  const statusMessage = ref('等待操作');
  const statusTone = ref<StatusTone>('idle');
  const activityLog = ref<UiLogItem[]>([]);
  const probeAutoFill = ref<ProbeAutoFillSummary | null>(null);
  const loginSteps = ref<StepItem[]>([
    { key: 'auth', label: '登录 Lumin', status: 'pending' },
    { key: 'account', label: '匹配平台账号', status: 'pending' },
    { key: 'platform', label: '建立平台会话', status: 'pending' },
    { key: 'menu', label: '点击菜单路径', status: 'pending' },
    { key: 'analyze', label: '分析接口与字段', status: 'pending' },
    { key: 'done', label: '生成代码', status: 'pending' },
  ]);
  const checkedTaskIds = ref<Set<string>>(new Set());
  const batchRunning = ref(false);
  let batchCancelled = false;
  const batchProgress = reactive({ total: 0, completed: 0, failed: 0, currentIndex: 0, currentTaskName: '' });
  const batchResults = ref<Record<string, BatchTaskResult>>({});
  let removePlatformProgressListener: (() => void) | null = null;

  const availableMarkets = computed<MarketOption[]>(() =>
    marketDirectory.value
      .filter((market) => matchesPlatform(form.platformId, market.marketId))
      .map((market) => ({
        label: market.marketName,
        value: market.marketId,
        accountCount: market.accountProxyList.filter((item) => item.loginEnabled !== false).length,
        marketUrl: market.marketUrl,
        marketHost: market.marketHost,
      })),
  );

  const platformOptions = computed<PlatformOption[]>(() =>
    marketDirectory.value.map((market) => ({
      value: market.marketId,
      label: `${market.marketId} / ${market.marketName}`,
    })),
  );

  const activePlatformName = computed(() => {
    const market = marketDirectory.value.find((m) => m.marketId === form.platformId);
    return market?.marketName ?? (form.platformId || '未选择');
  });

  const selectedMarketData = computed(() =>
    marketDirectory.value.find((market) => market.marketId === loginForm.marketId) ?? null,
  );

  const availableUsernames = computed<UsernameOption[]>(() => {
    const market = selectedMarketData.value;
    if (!market) {
      return [];
    }
    const uniqueAccounts = new Map<string, UsernameOption>();
    for (const account of market.accountProxyList) {
      const key = getAccountKey(market, account);
      if (!key || uniqueAccounts.has(key) || account.loginEnabled === false) {
        continue;
      }
      const accountTypeLabel =
        account.accountType != null && accountTypeMap[account.accountType]
          ? `（${accountTypeMap[account.accountType]}）`
          : '';
      uniqueAccounts.set(key, {
        label: `${account.accountName}${accountTypeLabel}`,
        value: key,
        accountName: account.accountName,
      });
    }
    return [...uniqueAccounts.values()];
  });

  const selectedUsernameLabel = computed(
    () => availableUsernames.value.find((item) => item.value === loginForm.username)?.label ?? '',
  );

  const filteredTasks = computed(() => {
    const tasks = imported.value?.extraction.tasks ?? [];
    const query = taskQuery.value.trim().toLowerCase();
    if (!query) {
      return tasks;
    }
    return tasks.filter((task) =>
      [task.title, task.featureName, task.menuPath, task.frequencyText, task.recommendedBucket]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query)),
    );
  });

  const currentTaskPosition = computed(() => {
    if (!selectedTask.value) {
      return 0;
    }
    const index = filteredTasks.value.findIndex((item) => item.id === selectedTask.value?.id);
    return index >= 0 ? index + 1 : 0;
  });

  const taskSummary = computed(() => {
    const total = imported.value?.extraction.tasks.length ?? 0;
    const visible = filteredTasks.value.length;
    if (!total) {
      return '还没有导入任务';
    }
    if (!taskQuery.value.trim()) {
      return `共 ${total} 个任务`;
    }
    return `共 ${total} 个任务，当前筛到 ${visible} 个`;
  });

  const checkedTaskCount = computed(() => checkedTaskIds.value.size);

  const isAllTasksChecked = computed(() => {
    const tasks = filteredTasks.value;
    return tasks.length > 0 && tasks.every((t) => checkedTaskIds.value.has(t.id));
  });

  function pushLog(tone: Exclude<StatusTone, 'idle'>, text: string) {
    const safeText = text.length > 180 ? `${text.slice(0, 180)}...` : text;
    activityLog.value = [
      {
        id: Date.now() + Math.floor(Math.random() * 1000),
        tone,
        text: safeText,
        at: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
      },
      ...activityLog.value,
    ].slice(0, 24);
  }

  function startStatus(text: string) {
    statusTone.value = 'working';
    statusMessage.value = text;
    pushLog('working', text);
  }

  function finishStatus(text: string) {
    statusTone.value = 'success';
    statusMessage.value = text;
    pushLog('success', text);
  }

  function failStatus(text: string) {
    statusTone.value = 'error';
    statusMessage.value = text;
    pushLog('error', text);
  }

  function syncMarketSelectionForPlatform() {
    const workspaceConfig = getPlatformWorkspaceConfig(form.platformId);
    const markets = availableMarkets.value;
    if (markets.length > 0) {
      const keepCurrent = markets.find((market) => market.value === loginForm.marketId);
      const nextMarket = keepCurrent ?? markets[0];
      loginForm.marketId = nextMarket.value;
      loginForm.platformUrl = getPlatformUrlFromMarket(
        marketDirectory.value.find((market) => market.marketId === nextMarket.value) ?? null,
      ) || workspaceConfig.defaultPlatformUrl;
      if (!availableUsernames.value.find((item) => item.value === loginForm.username)) {
        loginForm.username = availableUsernames.value[0]?.value ?? '';
      }
      return;
    }
    loginForm.marketId = workspaceConfig.defaultMarketId;
    loginForm.platformUrl = workspaceConfig.defaultPlatformUrl;
    loginForm.username = '';
  }

  onMounted(async () => {
    appContext.value = await window.crawlerStudio.getContext();
    const raw = window.localStorage.getItem(LOGIN_FORM_STORAGE_KEY);
    if (raw) {
      try {
        Object.assign(loginForm, JSON.parse(raw));
      } catch {
        window.localStorage.removeItem(LOGIN_FORM_STORAGE_KEY);
      }
    }

    removePlatformProgressListener = window.crawlerStudio.onPlatformLoginProgress((progress) => {
      if (progress.step === 'log') {
        pushLog('working', progress.message);
        return;
      }
      if (progress.step === 'error') {
        loginSteps.value = loginSteps.value.map((item) =>
          item.status === 'working' ? { ...item, status: 'error' } : item,
        );
        failStatus(progress.message);
        return;
      }
      loginSteps.value = loginSteps.value.map((item) => {
        if (item.key === progress.step) {
          return { ...item, status: progress.step === 'done' ? 'done' : 'working' };
        }
        if (item.status === 'working' && item.key !== progress.step) {
          return { ...item, status: 'done' };
        }
        return item;
      });
      startStatus(progress.message);
    });

    if (loginForm.luminUser && loginForm.luminPass) {
      await loadMarketDirectory(false);
    }
  });

  onBeforeUnmount(() => {
    removePlatformProgressListener?.();
  });

  watch(
    loginForm,
    (value) => {
      window.localStorage.setItem(LOGIN_FORM_STORAGE_KEY, JSON.stringify(value));
    },
    { deep: true },
  );

  watch(autoWrite, (value) => {
    window.localStorage.setItem(AUTO_WRITE_STORAGE_KEY, value ? '1' : '0');
  });

  watch(
    () => form.platformId,
    () => {
      syncMarketSelectionForPlatform();
    },
    { immediate: true },
  );

  async function loadMarketDirectory(showStatus = true) {
    if (!loginForm.luminUser || !loginForm.luminPass) {
      marketDirectoryError.value = '请先填写 Lumin 账号和密码';
      return;
    }
    loadingMarkets.value = true;
    marketDirectoryError.value = '';
    if (showStatus) {
      startStatus('正在加载可用交易市场与账号...');
    }
    try {
      const directory = await window.crawlerStudio.getLuminDirectory({
        luminUser: loginForm.luminUser,
        luminPass: loginForm.luminPass,
      });
      marketDirectory.value = directory.markets;
      marketDirectoryLoadedAt.value = directory.fetchedAt;
      syncMarketSelectionForPlatform();
      finishStatus(`市场目录已同步，共 ${directory.markets.length} 个交易市场`);
    } catch (caughtError) {
      marketDirectoryError.value = caughtError instanceof Error ? caughtError.message : '加载市场目录失败';
      failStatus(marketDirectoryError.value);
    } finally {
      loadingMarkets.value = false;
    }
  }

  function handleMarketChange(marketId: string) {
    loginForm.marketId = marketId;
    const market = marketDirectory.value.find((item) => item.marketId === marketId) ?? null;
    loginForm.platformUrl = getPlatformUrlFromMarket(market) || loginForm.platformUrl;
    loginForm.username = availableUsernames.value[0]?.value ?? '';
  }

  async function importDocument(filePath?: string | null) {
    importing.value = true;
    error.value = '';
    startStatus('正在导入需求文档...');
    try {
      const selectedPath = filePath ?? (await window.crawlerStudio.pickRequirementFile());
      if (!selectedPath) {
        return;
      }
      const nextImported = await window.crawlerStudio.importRequirement(selectedPath);
      imported.value = nextImported;
      applySuggestedInput(form, nextImported);
      const nextSelectedTask =
        nextImported.extraction.tasks.find((item) => item.id === nextImported.suggestedInput.selectedTaskId) ??
        nextImported.extraction.tasks[0] ??
        null;
      selectedTask.value = nextSelectedTask;
      if (nextSelectedTask) {
        applyTaskToForm(form, nextSelectedTask);
        loginForm.menuPath = nextSelectedTask.menuPath;
      }
      result.value = null;
      writeResult.value = null;
      probeAutoFill.value = null;
      taskQuery.value = '';
      finishStatus(nextSelectedTask ? `文档导入完成，已定位到任务「${nextSelectedTask.title}」` : '文档导入完成');
    } catch (caughtError) {
      error.value = caughtError instanceof Error ? caughtError.message : '导入文档失败';
      failStatus(error.value);
    } finally {
      importing.value = false;
    }
  }

  function selectTask(taskId: string) {
    const task = imported.value?.extraction.tasks.find((item) => item.id === taskId) ?? null;
    if (!task) {
      return;
    }
    selectedTask.value = task;
    applyTaskToForm(form, task);
    loginForm.menuPath = task.menuPath;
    result.value = null;
    writeResult.value = null;
    probeAutoFill.value = null;
    finishStatus(`已切换到任务「${task.title}」`);
  }

  async function submit() {
    loading.value = true;
    error.value = '';
    startStatus(`正在生成「${form.featureName || '未命名任务'}」代码草稿...`);
    try {
      result.value = await window.crawlerStudio.generateDraft(toPayload(form));
      syncFormWithGeneratedInput(form, result.value.input);
      writeResult.value = null;
      finishStatus('代码草稿已生成');
    } catch (caughtError) {
      error.value = caughtError instanceof Error ? caughtError.message : '生成失败';
      failStatus(error.value);
    } finally {
      loading.value = false;
    }
  }

  async function applyWrite() {
    writing.value = true;
    error.value = '';
    startStatus('正在写入 frontend_monkey...');
    try {
      writeResult.value = await window.crawlerStudio.applyWritePlan(toPayload(form));
      finishStatus(`写入完成，共写入 ${writeResult.value.writtenFiles.length} 个文件`);
    } catch (caughtError) {
      error.value = caughtError instanceof Error ? caughtError.message : '写入 frontend_monkey 失败';
      failStatus(error.value);
    } finally {
      writing.value = false;
    }
  }

  async function loginPlatform() {
    loggingIn.value = true;
    error.value = '';
    loginSteps.value = loginSteps.value.map((item) => ({ ...item, status: 'pending' }));
    probeAutoFill.value = null;
    startStatus('正在登录平台并探测接口...');
    try {
      const combined = await window.crawlerStudio.analyzeAndGenerate({
        login: {
          platformUrl: loginForm.platformUrl,
          marketId: loginForm.marketId,
          username: loginForm.username,
          luminUser: loginForm.luminUser,
          luminPass: loginForm.luminPass,
          menuPath: loginForm.menuPath,
          featureName: form.featureName,
          outputFields: [...form.outputFields],
        },
        generation: toPayload(form),
      });
      loginResult.value = combined.login;
      result.value = combined.generation;
      syncFormWithGeneratedInput(form, combined.generation.input);
      const suggestedTrace = loginResult.value.suggestedTrace;
      if (loginResult.value.dashboardOk && suggestedTrace) {
        probeAutoFill.value = {
          applied: true,
          taskTitle: selectedTask.value?.title || form.featureName || loginForm.menuPath || '当前任务',
          requestMethod: combined.generation.input.requestMethod ?? suggestedTrace.method,
          requestUrl: combined.generation.input.requestUrl ?? suggestedTrace.url,
          responseFieldHints: [...form.responseFieldHints],
        };
      }
      loginSteps.value = loginSteps.value.map((item) =>
        item.key === 'done'
          ? { ...item, status: 'done' }
          : item.status === 'working'
            ? { ...item, status: 'done' }
            : item,
      );
      writeResult.value = null;
      finishStatus('已完成菜单接口分析、接口回填和代码草稿生成');

      if (autoWrite.value) {
        try {
          writing.value = true;
          startStatus('自动写入 frontend_monkey...');
          writeResult.value = await window.crawlerStudio.applyWritePlan(toPayload(form));
          finishStatus(`自动写入完成，共写入 ${writeResult.value.writtenFiles.length} 个文件`);
        } catch (writeError) {
          pushLog('error', `自动写入失败: ${writeError instanceof Error ? writeError.message : String(writeError)}`);
        } finally {
          writing.value = false;
        }
      }
    } catch (caughtError) {
      error.value = caughtError instanceof Error ? caughtError.message : '平台登录失败';
      failStatus(error.value);
      loginSteps.value = loginSteps.value.map((item) =>
        item.status === 'working' ? { ...item, status: 'error' } : item,
      );
    } finally {
      loggingIn.value = false;
    }
  }

  async function cancelLogin() {
    if (!loggingIn.value) {
      return;
    }
    try {
      const cancelled = await window.crawlerStudio.cancelPlatformLogin();
      if (cancelled) {
        pushLog('error', '用户已取消分析');
      }
    } catch {
      // best-effort cancel
    }
  }

  function toggleTaskCheck(taskId: string) {
    const next = new Set(checkedTaskIds.value);
    if (next.has(taskId)) {
      next.delete(taskId);
    } else {
      next.add(taskId);
    }
    checkedTaskIds.value = next;
  }

  function toggleAllTasks() {
    if (isAllTasksChecked.value) {
      checkedTaskIds.value = new Set();
    } else {
      checkedTaskIds.value = new Set(filteredTasks.value.map((t) => t.id));
    }
  }

  async function runBatch() {
    const allTasks = imported.value?.extraction.tasks ?? [];
    const tasks = allTasks.filter((t) => checkedTaskIds.value.has(t.id));
    if (!tasks.length) {
      return;
    }

    batchRunning.value = true;
    batchCancelled = false;
    batchProgress.total = tasks.length;
    batchProgress.completed = 0;
    batchProgress.failed = 0;
    batchProgress.currentIndex = 0;
    batchProgress.currentTaskName = '';
    batchResults.value = {};

    for (let i = 0; i < tasks.length; i++) {
      if (batchCancelled) {
        break;
      }

      const task = tasks[i];
      batchProgress.currentIndex = i + 1;
      batchProgress.currentTaskName = task.featureName;

      selectedTask.value = task;
      applyTaskToForm(form, task);
      loginForm.menuPath = task.menuPath;

      loginSteps.value = loginSteps.value.map((s) => ({ ...s, status: 'pending' as const }));
      loggingIn.value = true;
      startStatus(`[${i + 1}/${tasks.length}] 正在分析「${task.featureName}」...`);

      try {
        const combined = await window.crawlerStudio.analyzeAndGenerate({
          login: {
            platformUrl: loginForm.platformUrl,
            marketId: loginForm.marketId,
            username: loginForm.username,
            luminUser: loginForm.luminUser,
            luminPass: loginForm.luminPass,
            menuPath: loginForm.menuPath,
            featureName: form.featureName,
            outputFields: [...form.outputFields],
          },
          generation: toPayload(form),
        });

        loginResult.value = combined.login;
        result.value = combined.generation;
        syncFormWithGeneratedInput(form, combined.generation.input);

        batchResults.value = { ...batchResults.value, [task.id]: { status: 'success', generation: combined.generation } };
        batchProgress.completed++;

        loginSteps.value = loginSteps.value.map((s) =>
          s.key === 'done'
            ? { ...s, status: 'done' as const }
            : s.status === 'working'
              ? { ...s, status: 'done' as const }
              : s,
        );
        pushLog('success', `[${i + 1}/${tasks.length}]「${task.featureName}」完成`);

        if (autoWrite.value) {
          try {
            writing.value = true;
            startStatus(`[${i + 1}/${tasks.length}] 自动写入「${task.featureName}」...`);
            writeResult.value = await window.crawlerStudio.applyWritePlan(toPayload(form));
            pushLog('success', `[${i + 1}/${tasks.length}]「${task.featureName}」写入完成`);
          } catch (writeError) {
            pushLog('error', `[${i + 1}/${tasks.length}]「${task.featureName}」写入失败: ${writeError instanceof Error ? writeError.message : String(writeError)}`);
          } finally {
            writing.value = false;
          }
        }
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        batchResults.value = { ...batchResults.value, [task.id]: { status: 'error', error: msg } };
        batchProgress.failed++;
        loginSteps.value = loginSteps.value.map((s) =>
          s.status === 'working' ? { ...s, status: 'error' as const } : s,
        );
        pushLog('error', `[${i + 1}/${tasks.length}]「${task.featureName}」失败`);
      } finally {
        loggingIn.value = false;
      }
    }

    batchRunning.value = false;
    const parts = [`批量完成: ${batchProgress.completed} 成功`];
    if (batchProgress.failed) {
      parts.push(`${batchProgress.failed} 失败`);
    }
    if (batchCancelled) {
      parts.push('(已取消)');
    }
    finishStatus(parts.join(', '));
  }

  async function cancelBatch() {
    batchCancelled = true;
    try {
      await window.crawlerStudio.cancelPlatformLogin();
    } catch {
      // best-effort
    }
    pushLog('error', '用户已取消批量执行');
  }

  function setPlatform(platformId: PlatformId) {
    form.platformId = platformId;
  }

  function updateOutputFields(rawValue: string) {
    form.outputFields = rawValue
      .split(/\n|,|，|、/)
      .map((item) => item.trim())
      .filter(Boolean);
  }

  function updateResponseHints(rawValue: string) {
    form.responseFieldHints = rawValue
      .split(/\n|,|，|、/)
      .map((item) => item.trim())
      .filter(Boolean);
  }

  return {
    appContext,
    form,
    loginForm,
    loading,
    importing,
    writing,
    loggingIn,
    autoGenerating,
    autoWrite,
    loadingMarkets,
    marketDirectory,
    marketDirectoryLoadedAt,
    marketDirectoryError,
    platformOptions,
    activePlatformName,
    availableMarkets,
    availableUsernames,
    selectedMarketData,
    selectedUsernameLabel,
    taskQuery,
    filteredTasks,
    currentTaskPosition,
    taskSummary,
    result,
    imported,
    selectedTask,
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
    setPlatform,
    importDocument,
    selectTask,
    toggleTaskCheck,
    toggleAllTasks,
    runBatch,
    cancelBatch,
    applyWrite,
    loginPlatform,
    cancelLogin,
    loadMarketDirectory,
    handleMarketChange,
    updateOutputFields,
    updateResponseHints,
  };
}
