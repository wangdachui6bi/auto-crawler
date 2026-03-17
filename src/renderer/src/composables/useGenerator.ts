import { onMounted, reactive, ref } from 'vue';
import type {
  AppContext,
  GenerationInput,
  GenerationResult,
  ImportResult,
  PlatformId,
  RequirementTask,
  WritePlanApplyResult,
  WritePlanPreview,
} from '@shared/types';

const initialForm: GenerationInput = {
  docPath: '',
  platformId: 'PHBSD',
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
  responseFieldHints: [],
  targetBucket: 'dailyDataOptions',
  dateRangeHint: '[-7, 1]',
  notes: [],
  generatorPreset: 'generic',
};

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
  form.responseFieldHints = imported.suggestedInput.responseFieldHints ?? form.responseFieldHints;
  form.targetBucket = imported.suggestedInput.targetBucket ?? form.targetBucket;
  form.dateRangeHint = imported.suggestedInput.dateRangeHint ?? form.dateRangeHint;
  form.notes = imported.suggestedInput.notes ?? form.notes;
  form.generatorPreset = imported.suggestedInput.generatorPreset ?? form.generatorPreset;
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
  form.responseFieldHints = task.responseFieldHints;
  form.targetBucket = task.recommendedBucket;
  form.dateRangeHint = task.dateRangeHint;
  form.notes = task.notes;
  form.generatorPreset = task.generatorPreset;
  if (task.recommendedPlatformId) {
    form.platformId = task.recommendedPlatformId;
  }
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
    responseFieldHints: [...form.responseFieldHints],
    targetBucket: form.targetBucket,
    dateRangeHint: form.dateRangeHint,
    notes: [...form.notes],
    generatorPreset: form.generatorPreset,
  };
}

export function useGenerator() {
  const form = reactive<GenerationInput>({ ...initialForm });
  const loading = ref(false);
  const importing = ref(false);
  const previewingWrite = ref(false);
  const writing = ref(false);
  const result = ref<GenerationResult | null>(null);
  const imported = ref<ImportResult | null>(null);
  const selectedTask = ref<RequirementTask | null>(null);
  const writePreview = ref<WritePlanPreview | null>(null);
  const writeResult = ref<WritePlanApplyResult | null>(null);
  const appContext = ref<AppContext | null>(null);
  const error = ref('');

  onMounted(async () => {
    appContext.value = await window.crawlerStudio.getContext();
  });

  async function importDocument(filePath?: string | null) {
    importing.value = true;
    error.value = '';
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
      } else if (nextImported.extraction.platformHints.length === 1) {
        form.platformId = nextImported.extraction.platformHints[0];
      }
      result.value = null;
      writePreview.value = null;
      writeResult.value = null;
    } catch (caughtError) {
      error.value = caughtError instanceof Error ? caughtError.message : '导入文档失败';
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
    result.value = null;
    writePreview.value = null;
    writeResult.value = null;
  }

  async function submit() {
    loading.value = true;
    error.value = '';
    try {
      result.value = await window.crawlerStudio.generateDraft(toPayload(form));
      writePreview.value = null;
      writeResult.value = null;
    } catch (caughtError) {
      error.value = caughtError instanceof Error ? caughtError.message : '生成失败';
    } finally {
      loading.value = false;
    }
  }

  async function previewDiff() {
    previewingWrite.value = true;
    error.value = '';
    try {
      writePreview.value = await window.crawlerStudio.previewWritePlan(toPayload(form));
    } catch (caughtError) {
      error.value = caughtError instanceof Error ? caughtError.message : '预览 diff 失败';
    } finally {
      previewingWrite.value = false;
    }
  }

  async function applyWrite() {
    writing.value = true;
    error.value = '';
    try {
      writeResult.value = await window.crawlerStudio.applyWritePlan(toPayload(form));
    } catch (caughtError) {
      error.value = caughtError instanceof Error ? caughtError.message : '写入 frontend_monkey 失败';
    } finally {
      writing.value = false;
    }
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
    setPlatform,
    importDocument,
    selectTask,
    previewDiff,
    applyWrite,
    updateOutputFields,
    updateResponseHints,
  };
}
