import { onMounted, reactive, ref } from 'vue';
import type {
  AppContext,
  GenerationInput,
  GenerationResult,
  ImportResult,
  PlatformId,
  WritePlanApplyResult,
  WritePlanPreview,
} from '@shared/types';

const initialForm: GenerationInput = {
  docPath: '',
  platformId: 'PHBSD',
  featureName: '',
  menuPath: '',
  requirementText: '',
  outputFields: [],
  requestMethod: 'POST',
  requestUrl: '',
  responseFieldHints: [],
  targetBucket: 'dailyDataOptions',
  dateRangeHint: '[-7, 1]',
};

function applySuggestedInput(form: GenerationInput, imported: ImportResult) {
  form.docPath = imported.suggestedInput.docPath ?? form.docPath;
  form.featureName = imported.suggestedInput.featureName ?? form.featureName;
  form.menuPath = imported.suggestedInput.menuPath ?? form.menuPath;
  form.requirementText = imported.suggestedInput.requirementText ?? form.requirementText;
  form.outputFields = imported.suggestedInput.outputFields ?? form.outputFields;
  form.requestMethod = imported.suggestedInput.requestMethod ?? form.requestMethod;
  form.requestUrl = imported.suggestedInput.requestUrl ?? form.requestUrl;
  form.responseFieldHints = imported.suggestedInput.responseFieldHints ?? form.responseFieldHints;
  form.targetBucket = imported.suggestedInput.targetBucket ?? form.targetBucket;
  form.dateRangeHint = imported.suggestedInput.dateRangeHint ?? form.dateRangeHint;
}

export function useGenerator() {
  const form = reactive<GenerationInput>({ ...initialForm });
  const loading = ref(false);
  const importing = ref(false);
  const previewingWrite = ref(false);
  const writing = ref(false);
  const result = ref<GenerationResult | null>(null);
  const imported = ref<ImportResult | null>(null);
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
      if (nextImported.extraction.platformHints.length === 1) {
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

  async function submit() {
    loading.value = true;
    error.value = '';
    try {
      result.value = await window.crawlerStudio.generateDraft({ ...form });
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
      writePreview.value = await window.crawlerStudio.previewWritePlan({ ...form });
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
      writeResult.value = await window.crawlerStudio.applyWritePlan({ ...form });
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
    writePreview,
    writeResult,
    error,
    submit,
    setPlatform,
    importDocument,
    previewDiff,
    applyWrite,
    updateOutputFields,
    updateResponseHints,
  };
}
