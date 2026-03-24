import type { GenerationInput, GeneratedArtifact, OptionBucket, PlatformProfile } from '../../shared/types.js';

type PhzjxFieldSpec = {
  label: string;
  key?: string;
  getter?: 'agentType' | 'confirmTime';
};

type PhzjxPresetSpec = {
  preset: GenerationInput['generatorPreset'];
  exportName: string;
  className: string;
  targetPath: string;
  importPath: string;
  displayName: string;
  frequencyImport: 'MONTHLY' | 'DAILY';
  routeType: 'monthly' | 'daily';
  requestUrl: string;
  requestData: string[];
  rowFilter: {
    field: string;
    removeLiteral: string;
  };
  fields: PhzjxFieldSpec[];
};

const PHZJX_SETTLEMENT_SHARED_PATH = 'src/province/PHZJX/spiderFunc/private/spotSimulatedSettlementShared.ts';

const phzjxSettlementPresets: PhzjxPresetSpec[] = [
  {
    preset: 'phzjx_monthly_in_province_spot_simulated_settlement_electricity_side',
    exportName: 'monthlyInProvinceSpotSimulatedSettlementElectricitySide',
    className: 'Crawler',
    targetPath: 'src/province/PHZJX/spiderFunc/private/monthlyInProvinceSpotSimulatedSettlementElectricitySide.ts',
    importPath: './private/monthlyInProvinceSpotSimulatedSettlementElectricitySide',
    displayName: '省内现货模拟月度结算_用电侧',
    frequencyImport: 'MONTHLY',
    routeType: 'monthly',
    requestUrl: '/px-jx-settlement-out//SpotSbsMonth/loadYdc',
    requestData: ['begin_month: this.date', 'end_month: this.date', 'page: 1', 'rows: 9999'],
    rowFilter: {
      field: 'SCCY_NAME',
      removeLiteral: '合计',
    },
    fields: [
      { label: '市场成员名称', key: 'SCCY_NAME' },
      { label: '结算月份', key: 'SBS_MONTH_STR' },
      { label: '用户类型', key: 'YH_TYPE_NAME' },
      { label: '代理购电类型', getter: 'agentType' },
      { label: '中长期合约-合同电量', key: 'HT_ENG' },
      { label: '中长期合约-合同均价', key: 'HT_PRICE' },
      { label: '中长期合约-合同电费', key: 'HT_FEE' },
      { label: '日前市场偏差-日前申报电量', key: 'RQ_SB_ENERGY' },
      { label: '日前市场偏差-日前偏差电费', key: 'RQ_PCDF' },
      { label: '实时市场偏差-实际用电量', key: 'REAL_YDL' },
      { label: '实时市场偏差-实时偏差电费', key: 'REAL_PCDF' },
      { label: '绿色电能量合同转让收支费用', key: 'HTZR_JCFEE' },
      { label: '日用电量与月度用电量偏差-日24时段用电量合计', key: 'DAY_SUM_YDL' },
      { label: '日用电量与月度用电量偏差-实际月度用电量', key: 'MONTH_YDL' },
      { label: '日用电量与月度用电量偏差-月度调平电量', key: 'MONTH_YDL_PCDL' },
      { label: '日用电量与月度用电量偏差-调平电量偏差率(%)', key: 'MONTH_YDL_PC_RATE' },
      { label: '日用电量与月度用电量偏差-调平电价', key: 'MONTH_PCDL_SBS_PRICE' },
      { label: '日用电量与月度用电量偏差-调平电费', key: 'MONTH_PCDL_SBS_FEE' },
      { label: '电能量电费合计-电能量电费', key: 'DNL_FEE' },
      { label: '电能量电费合计-电能量均价', key: 'DNL_PRICE' },
      { label: '资金余缺费用-发电侧成本类费用分摊', key: 'ZJYQ_CBFY_FT' },
      { label: '资金余缺费用-阻塞费分摊', key: 'ZJYQ_BLOCK_FT' },
      { label: '资金余缺费用-不平衡资金分摊', key: 'ZJYQ_PHZJ_FT' },
      { label: '资金余缺费用-偏差回收费', key: 'FTBC_CEHS' },
      { label: '资金余缺费用-偏差回收费返还', key: 'FTBC_FYC_CEHS' },
      { label: '资金余缺费用-资金余缺费用合计', key: 'ZJYQ_SUM' },
      { label: '结算合计-结算费用', key: 'SUM_FEE' },
      { label: '结算合计-结算均价', key: 'SBS_AVG_PRICE' },
      { label: '对比中长期结算清算退补-清算退补总费', key: 'CLEAR_TB_FEE' },
      { label: '对比中长期结算清算退补-退补零售客户', key: 'CLEAR_TB_LSYH_FEE' },
      { label: '对比中长期结算清算退补-退补售电公司', key: 'CLEAR_TB_SDGS_FEE' },
      { label: '备注', key: 'REMARKS' },
      { label: '确认状态', key: 'CFM_STATE_NAME' },
      { label: '确认时间', getter: 'confirmTime' },
      { label: '争议内容', key: 'CFM_NOTE' },
    ],
  },
  {
    preset: 'phzjx_daily_in_province_spot_simulated_settlement_summary_electricity_side',
    exportName: 'dailyInProvinceSpotSimulatedSettlementSummaryElectricitySide',
    className: 'Crawler',
    targetPath: 'src/province/PHZJX/spiderFunc/private/dailyInProvinceSpotSimulatedSettlementSummaryElectricitySide.ts',
    importPath: './private/dailyInProvinceSpotSimulatedSettlementSummaryElectricitySide',
    displayName: '省内现货模拟结算日结算_用电侧-现货日结算汇总',
    frequencyImport: 'DAILY',
    routeType: 'daily',
    requestUrl: '/px-jx-settlement-out//SpotYdcSbsDay/loadSbsDay',
    requestData: [
      'begin_date: this.date',
      'end_date: this.date',
      "state: ''",
      "query_version: dayjs(this.date).format('YYYY')",
      'page: 1',
      'rows: 9999',
    ],
    rowFilter: {
      field: 'SDGS_NAME',
      removeLiteral: '合计',
    },
    fields: [
      { label: '市场成员名称', key: 'SDGS_NAME' },
      { label: '结算日', key: 'SBS_DAY_STR' },
      { label: '代理购电类型', getter: 'agentType' },
      { label: '中长期合约-合同电量', key: 'HT_ENG' },
      { label: '中长期合约-合同均价', key: 'HT_PRICE' },
      { label: '中长期合约-中长期差价电费', key: 'HT_FEE' },
      { label: '日前市场-日前出清电量', key: 'RQ_BID_YDL' },
      { label: '日前市场-日前价差电费', key: 'RQ_PCDF' },
      { label: '实时市场-实际用电量', key: 'REAL_YDL' },
      { label: '实时市场-实时全电量电费', key: 'REAL_PCDF' },
      { label: '绿色电能量合同转让收支费用', key: 'HTZR_JCFEE' },
      { label: '电能量电费合计-电费合计', key: 'SUM_FEE' },
      { label: '电能量电费合计-结算均价', key: 'SBS_AVG_PRICE' },
      { label: '确认状态', key: 'CFM_STATE_NAME' },
      { label: '确认时间', getter: 'confirmTime' },
      { label: '争议内容', key: 'CFM_NOTE' },
    ],
  },
  {
    preset: 'phzjx_daily_in_province_spot_simulated_settlement_24_period_detail_electricity_side',
    exportName: 'dailyInProvinceSpotSimulatedSettlement24PeriodDetailElectricitySide',
    className: 'Crawler',
    targetPath: 'src/province/PHZJX/spiderFunc/private/dailyInProvinceSpotSimulatedSettlement24PeriodDetailElectricitySide.ts',
    importPath: './private/dailyInProvinceSpotSimulatedSettlement24PeriodDetailElectricitySide',
    displayName: '省内现货模拟结算日结算_用电侧-24时段结算明细',
    frequencyImport: 'DAILY',
    routeType: 'daily',
    requestUrl: '/px-jx-settlement-out//SpotYdcSbsDay/loadSbs24Seg',
    requestData: [
      'begin_date: this.date',
      'end_date: this.date',
      "eng_type: ''",
      "query_version: dayjs(this.date).format('YYYY')",
      'page: 1',
      'rows: 9999',
    ],
    rowFilter: {
      field: 'SDGS_NAME',
      removeLiteral: '合计',
    },
    fields: [
      { label: '市场成员名称', key: 'SDGS_NAME' },
      { label: '结算日', key: 'SBS_DAY_STR' },
      { label: '时刻', key: 'PERIOD_NAME' },
      { label: '时段标识', key: 'ENG_TYPE' },
      { label: '代理购电类型', getter: 'agentType' },
      { label: '中长期合约-合同电量', key: 'HT_ENG' },
      { label: '中长期合约-合同均价', key: 'HT_PRICE' },
      { label: '中长期合约-中长期差价电费', key: 'HT_FEE' },
      { label: '日前市场-日前出清电量', key: 'RQ_BID_YDL' },
      { label: '日前市场-日前市场平均价', key: 'RQ_AVG_PRICE' },
      { label: '日前市场-日前差价电费', key: 'RQ_PCDF' },
      { label: '实时市场-实际用电量', key: 'REAL_YDL' },
      { label: '实时市场-实时市场平均价', key: 'REAL_AVG_PRICE' },
      { label: '实时市场-实时全电量电费', key: 'REAL_PCDF' },
      { label: '绿色电能量合同转让收支费用', key: 'HTZR_JCFEE' },
      { label: '电能量电费合计-电费合计', key: 'SUM_FEE' },
      { label: '电能量电费合计-结算均价', key: 'SBS_AVG_PRICE' },
    ],
  },
];

function escapeSingleQuotes(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function toCamelCase(tokens: string[]): string {
  return tokens
    .map((chunk, index) => {
      const lower = chunk.toLowerCase();
      if (index === 0) {
        return lower;
      }
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join('');
}

const CHINESE_SEMANTIC_RULES: Array<[RegExp, string[]]> = [
  [/系统负荷预测\s*日/g, ['daily', 'system', 'load', 'forecast']],
  [/月度省内关键输电断面可用容量/g, ['monthly', 'provincial', 'key', 'flowgate', 'available', 'capacity']],
  [/重要线路实际停运情况/g, ['important', 'way', 'stop', 'condition']],
  [/实际停运情况/g, ['actual', 'outage', 'situation']],
  [/重要通道实际输电情况/g, ['actual', 'transmission', 'situation', 'important', 'channels']],
  [/重要线路/g, ['important', 'line']],
  [/系统负荷预测/g, ['system', 'load', 'forecast']],
  [/发电总出力预测/g, ['generation', 'total', 'output', 'forecast']],
  [/发电总出力/g, ['generation', 'total', 'output']],
  [/实际输电情况/g, ['actual', 'transmission', 'situation']],
  [/输电情况/g, ['transmission', 'situation']],
  [/可用容量/g, ['available', 'capacity']],
  [/结算明细/g, ['settlement', 'detail']],
  [/结算汇总/g, ['settlement', 'summary']],
  [/结算结果/g, ['settlement', 'result']],
  [/出清结果/g, ['clearing', 'result']],
  [/出清信息/g, ['clearing', 'info']],
  [/检修计划执行情况/g, ['maintenance', 'plan', 'execution']],
  [/检修计划/g, ['maintenance', 'plan']],
  [/投产退役计划/g, ['equipment', 'plan']],
  [/信息披露报告/g, ['information', 'disclosure', 'report']],
  [/交易公告/g, ['trade', 'announcement']],
  [/交易日历/g, ['trade', 'calendar']],
  [/市场出清结果/g, ['market', 'clearing', 'result']],
  [/市场出清/g, ['market', 'clearing']],
  [/市场信息/g, ['market', 'info']],
  [/重要通道/g, ['important', 'channel']],
  [/重要线路与变压器/g, ['important', 'line', 'transformer']],
  [/输电断面/g, ['transmission', 'section']],
  [/联络线/g, ['interconnection', 'line']],
  [/电网运行/g, ['grid', 'operation']],
  [/电网负荷/g, ['grid', 'load']],
  [/系统负荷/g, ['system', 'load']],
  [/新能源/g, ['renewable', 'energy']],
  [/水电含抽蓄/g, ['hydropower', 'and', 'reservoir']],
  [/辅助服务/g, ['ancillary', 'service']],
  [/市场主体/g, ['market', 'participant']],
  [/电网代理购电/g, ['grid', 'agent', 'power', 'purchase']],
  [/用电侧/g, ['electricity', 'side']],
  [/发电侧/g, ['generation', 'side']],
  [/省内/g, ['in', 'province']],
  [/省间/g, ['inter', 'provincial']],
  [/日前/g, ['day', 'ahead']],
  [/日内/g, ['intra', 'day']],
  [/实时/g, ['real', 'time']],
  [/日度/g, ['daily']],
  [/周度/g, ['weekly']],
  [/月度/g, ['monthly']],
  [/季度/g, ['quarterly']],
  [/年度/g, ['yearly']],
  [/(^|\s)日(?=$|\s)/g, ['daily']],
  [/(^|\s)月(?=$|\s)/g, ['monthly']],
  [/时段/g, ['period']],
  [/时刻/g, ['time']],
  [/节点/g, ['node']],
  [/断面/g, ['section']],
  [/通道/g, ['channel']],
  [/线路/g, ['line']],
  [/约束/g, ['constraint']],
  [/负荷/g, ['load']],
  [/出力/g, ['output']],
  [/电量/g, ['electricity']],
  [/电价|均价/g, ['price']],
  [/电费|费用/g, ['fee']],
  [/容量/g, ['capacity']],
  [/计划/g, ['plan']],
  [/执行/g, ['execution']],
  [/预测/g, ['forecast']],
  [/实际/g, ['actual']],
  [/查询/g, ['query']],
  [/情况/g, ['situation']],
  [/信息/g, ['info']],
  [/报告/g, ['report']],
  [/结果/g, ['result']],
  [/汇总/g, ['summary']],
  [/明细/g, ['detail']],
  [/披露/g, ['disclosure']],
];

function dedupeTokens(tokens: string[]): string[] {
  const seen = new Set<string>();
  return tokens.filter((token) => {
    if (!token || seen.has(token)) {
      return false;
    }
    seen.add(token);
    return true;
  });
}

function extractChineseSemanticTokens(value: string): string[] {
  let remaining = value.replace(/[()（）【】[\]{}]/g, ' ').replace(/[_/\\-]+/g, ' ');
  const tokens: string[] = [];

  for (const [pattern, mappedTokens] of CHINESE_SEMANTIC_RULES) {
    remaining = remaining.replace(pattern, (matched) => {
      if (matched.trim()) {
        tokens.push(...mappedTokens);
      }
      return ' ';
    });
  }

  return dedupeTokens(tokens);
}

function extractFallbackTokens(fallbacks: string[]): string[] {
  for (const fallback of fallbacks) {
    const urlSegment = fallback.split('/').filter(Boolean).pop();
    if (urlSegment && /[A-Za-z]/.test(urlSegment)) {
      const parts = urlSegment.split(/[^a-zA-Z0-9]+/).filter((chunk) => /[A-Za-z]/.test(chunk));
      if (parts.length > 0) {
        return parts;
      }
    }
  }

  return fallbacks
    .flatMap((item) => item.split(/[^a-zA-Z0-9]+/))
    .filter((chunk) => /[A-Za-z]/.test(chunk))
    .slice(0, 3);
}

function toIdentifier(value: string, fallbacks: string[] = []): string {
  const cleaned = value
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((chunk) => /[A-Za-z0-9]/.test(chunk));

  if (cleaned.length > 0) {
    return toCamelCase(cleaned);
  }

  const semanticTokens = extractChineseSemanticTokens(value);
  if (semanticTokens.length > 0) {
    return toCamelCase(semanticTokens);
  }

  const semanticFallbackTokens = extractChineseSemanticTokens(fallbacks.join(' '));
  if (semanticFallbackTokens.length > 0) {
    return toCamelCase(semanticFallbackTokens);
  }

  const fallbackTokens = extractFallbackTokens(fallbacks);
  if (fallbackTokens.length > 0) {
    return toCamelCase(fallbackTokens);
  }

  return 'generatedFeature';
}

function toClassName(value: string, fallbacks: string[] = []): string {
  const identifier = toIdentifier(value, fallbacks);
  return identifier.charAt(0).toUpperCase() + identifier.slice(1);
}

function buildTitle(input: GenerationInput): string[] {
  const fields = input.outputFields.length > 0 ? input.outputFields : ['指标名称', '指标值'];
  return ['日期', ...fields.filter((item) => item !== '日期')];
}

function buildFieldMapping(title: string[], responseFieldHints: string[]): Array<[string, string]> {
  return title
    .filter((label) => label !== '日期')
    .map((label, index) => [label, responseFieldHints[index] ?? `TODO_${index + 1}`]);
}

function renderMappingObject(mapping: Array<[string, string]>): string {
  return mapping.length === 0
    ? '  // TODO: 补充字段映射'
    : mapping
    .map(([label, value]) => `  '${escapeSingleQuotes(label)}': ${value === 'this.date' ? value : `'${escapeSingleQuotes(value)}'`},`)
    .join('\n');
}

function renderRowsSetter(): string {
  return `  setData(rows: string[][]) {
    this.title.forEach((columnName, index) => {
      this.setColumnWithData(
        columnName,
        rows.map((row) => row[index] ?? '')
      );
    });
  }`;
}

function renderPathHelpers(rowsPath?: string): string {
  const normalizedRowsPath = rowsPath?.trim() ? rowsPath.trim() : '';
  return `const RESPONSE_ROWS_PATH = '${escapeSingleQuotes(normalizedRowsPath)}';

function getByPath(source: any, path: string) {
  if (!path) {
    return source;
  }
  return path.split('.').reduce((current: any, segment) => {
    if (current == null) {
      return undefined;
    }
    return current[segment];
  }, source);
}`;
}

function getPhzjxPreset(input: GenerationInput): PhzjxPresetSpec | undefined {
  return phzjxSettlementPresets.find((item) => item.preset === input.generatorPreset);
}

function buildPhzjxSupportArtifact(): GeneratedArtifact {
  return {
    kind: 'support',
    path: PHZJX_SETTLEMENT_SHARED_PATH,
    description: '江西现货模拟结算共享 helper，负责 currentRoute、request 和字段回退',
    content: `import { TreeNode } from '@/utils/base';
import { log_error } from '@/utils/common';
import request, { getMemberId } from '@/utils/request';

const topLabel = '我的结算';
const monthlyMenuLabel = '省内现货模拟月度结算_用电侧_*';
const dailyMenuLabel = '省内现货模拟结算日结算_用电侧_*';

type RouteType = 'monthly' | 'daily';
type SettlementRow = Record<string, any>;

export async function getSettlementContext(routeType: RouteType) {
  const memberId = await getMemberId();
  const currentRoute = await TreeNode.getNodeUrlByTop(
    topLabel,
    routeType === 'monthly' ? monthlyMenuLabel : dailyMenuLabel
  );
  if (!currentRoute) {
    log_error('获取 currentRoute 失败', routeType);
  }
  return {
    memberId,
    currentRoute: currentRoute || '/dashboard',
  };
}

export async function querySettlementRows(
  url: string,
  currentRoute: string,
  data: Record<string, string | number>
): Promise<SettlementRow[]> {
  const response = (await request({
    url,
    method: 'POST',
    data: new URLSearchParams(
      Object.entries(data).reduce(
        (params, [key, value]) => {
          params[key] = \`\${value ?? ''}\`;
          return params;
        },
        {} as Record<string, string>
      )
    ),
    headers: {
      currentRoute,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
  })) as {
    rows?: SettlementRow[];
  };

  if (!Array.isArray(response?.rows)) {
    log_error('获取结算数据失败', response);
  }
  return response.rows ?? [];
}

export function getAgentPowerPurchaseType(row: SettlementRow) {
  return row.DLGD_TYPE_NAME ?? row.DLGD_TYPE ?? '';
}

export function getConfirmTime(row: SettlementRow) {
  return row.CFM_TIME_STR ?? row.UTIME_STR ?? row.UTIME ?? '';
}

export function getValue(row: SettlementRow, key: string) {
  return row[key] ?? '';
}
`,
  };
}

function buildPhzjxPresetSpiderArtifact(input: GenerationInput, preset: PhzjxPresetSpec): GeneratedArtifact {
  const requestedLabels = new Set(input.outputFields);
  const selectedFields = preset.fields.filter((field) => requestedLabels.size === 0 || requestedLabels.has(field.label));
  const title = ['日期', ...selectedFields.map((field) => field.label)];
  const titleCode = title.map((item) => `'${escapeSingleQuotes(item)}'`).join(',\n      ');
  const mapperLines = selectedFields.map((field) => {
    if (field.getter === 'agentType') {
      return `        getAgentPowerPurchaseType(item),`;
    }
    if (field.getter === 'confirmTime') {
      return `        getConfirmTime(item),`;
    }
    return `        getValue(item, '${field.key}'),`;
  });
  const notes = input.notes.map((item) => `// ${escapeSingleQuotes(item)}`).join('\n');
  const dayjsImport = preset.routeType === 'daily' ? "import { dayjs } from 'element-plus';\n" : '';

  return {
    kind: 'spider',
    path: preset.targetPath,
    description: `PHZJX 私有结算模板，直接按 ${preset.displayName} 的旧页接口模式生成`,
    content: `${dayjsImport}import CsvTableBase, { commonCrawlerFunc } from '@/utils/baseDanfo';
import { log_info } from '@/utils/common';
import { CrawlerFrequency } from '@/utils/constants';
import {
  getAgentPowerPurchaseType,
  getConfirmTime,
  getSettlementContext,
  getValue,
  querySettlementRows,
} from './spotSimulatedSettlementShared';

class ${preset.className} extends CsvTableBase {
  get title() {
    return [
      ${titleCode}
    ];
  }

  get alias() {
    return this.title.map((item) => [item]);
  }

  get exception() {
    return [];
  }

  get ignore() {
    return [];
  }

  protected rows = 1;
  protected cols = this.title.length;

  async getOriginData() {
    const { memberId, currentRoute } = await getSettlementContext('${preset.routeType}');
    this.fileName = memberId;
    return querySettlementRows('${preset.requestUrl}', currentRoute, {
      ${preset.requestData.join(',\n      ')},
    });
  }

  handleData(data: Record<string, any>[]) {
    return data
      .filter((item) => item.${preset.rowFilter.field} !== '${preset.rowFilter.removeLiteral}')
      .map((item) => [
        this.date,
${mapperLines.join('\n')}
      ]);
  }

${renderRowsSetter()}

  async work() {
    const res = await this.getOriginData();
    if (!res.length) {
      log_info('数据为空');
      this.setEmptyWithTitle();
      return;
    }

    const rowsArr = this.handleData(res);
    if (!rowsArr.length) {
      log_info('过滤后数据为空');
      this.setEmptyWithTitle();
      return;
    }

    this.rows = rowsArr.length;
    this.init(false);
    this.setData(rowsArr);
  }
}

export default async function (selectedRange: string[]) {
  return commonCrawlerFunc(selectedRange, ${preset.className}, '${escapeSingleQuotes(input.featureName)}', CrawlerFrequency.${preset.frequencyImport});
}
${notes}
// 菜单路径: ${escapeSingleQuotes(input.menuPath)}
// 文档来源: ${escapeSingleQuotes(input.docPath)}
`,
  };
}

function buildGenericSpiderBody(input: GenerationInput, profile: PlatformProfile): { functionName: string; className: string; content: string } {
  const namingHints = [input.menuPath ?? '', input.requestUrl ?? '', ...input.responseFieldHints];
  const functionName = toIdentifier(input.featureName, namingHints);
  const className = toClassName(input.featureName, namingHints);
  const title = buildTitle(input);
  const titleCode = title.map((item) => `'${escapeSingleQuotes(item)}'`).join(', ');
  const mappingCode = renderMappingObject(buildFieldMapping(title, input.responseFieldHints));
  const requestMethod = escapeSingleQuotes(input.requestMethod ?? 'POST');
  const requestUrl = escapeSingleQuotes(input.requestUrl ?? '/TODO/replace-with-real-api');
  const menuPath = escapeSingleQuotes(input.menuPath);
  const docPath = escapeSingleQuotes(input.docPath);
  const featureName = escapeSingleQuotes(input.featureName);
  const commentLines = input.notes.map((item) => `// ${escapeSingleQuotes(item)}`).join('\n');

  if (input.templateKind === 'file') {
    const topLabel = escapeSingleQuotes(input.menuPath.split('/')[0]?.trim() || '顶级菜单名称xx');
    const label = escapeSingleQuotes(input.menuPath.split('/').pop()?.trim() || input.featureName);
    return {
      functionName,
      className,
      content: `import { InfoNode } from '@/utils/base';
import { log_info, extractAttachments, handleBatchUploadFile, fileCrawlerFunc } from '@/utils/common';
import { dayjs } from 'element-plus';
import { CrawlerFrequency } from '@/utils/constants';

const topMenuLabel = '${topLabel}';
const menuLabel = '${label}';

async function getData(date: string) {
  const guid = await InfoNode.getMenuGuid(topMenuLabel, menuLabel);
  return await InfoNode.queryMenuData(topMenuLabel, menuLabel, guid, dayjs(date).format('YYYY年MM月'), 1000);
}

async function work(date: string) {
  const res = await getData(date);
  const attachments = await extractAttachments(JSON.stringify(res));

  if (!attachments.length) {
    log_info('没有文件', date);
    return;
  }
  await handleBatchUploadFile({
    fileList: attachments,
    date,
    ossName: '${featureName}',
  });
}

export default async function (selectedRange: string[]) {
  return fileCrawlerFunc(selectedRange, work, CrawlerFrequency.MONTHLY, menuLabel);
}
// 基于 frontend_monkey/src/demo/template/file-demo.ts 生成
${commentLines}
// 菜单路径: ${menuPath}
// 文档来源: ${docPath}
`,
    };
  }

  if (profile.id === 'PHBSD') {
    return {
      functionName,
      className,
      content: `import { log_info } from '@/utils/common';
import CsvTableBase, { commonCrawlerFunc } from '@/utils/baseDanfo';
import { sdGmRequest } from '../utils/request';

${renderPathHelpers(input.responseRowsPath)}

const FIELD_MAPPING = {
${mappingCode}
};

class ${className} extends CsvTableBase {
  get title() {
    return [${titleCode}];
  }

  get alias() {
    return this.title.map((title) => [title]);
  }

  get exception() {
    return [];
  }

  get ignore() {
    return [];
  }

  protected rows = 1;
  protected cols = this.title.length;
  protected times: string[] = [];

  constructor(date: string, sendToStorage: boolean, csvName: string) {
    super(date, sendToStorage, csvName);
  }

  async getOriginData() {
    return await sdGmRequest({
      url: '${requestUrl}',
      method: '${requestMethod}',
      headers: {
        'X-Web-Path': '${menuPath || '/TODO/X-Web-Path'}',
      },
      data: {
        date: this.date,
      },
    }).then((res) => {
      const rows = RESPONSE_ROWS_PATH ? getByPath(res, RESPONSE_ROWS_PATH) : res?.data?.data;
      return Array.isArray(rows) ? rows : [];
    });
  }

  handleData(data: Record<string, any>[]) {
    const result: string[][] = [];
    data.forEach((item: any) => {
      result.push(
        this.title.map((columnName) => {
          if (columnName === '日期') {
            return this.date;
          }
          const fieldKey = FIELD_MAPPING[columnName as keyof typeof FIELD_MAPPING];
          return getByPath(item, fieldKey) ?? '';
        })
      );
    });
    return result;
  }

${renderRowsSetter()}

  async work() {
    const res = await this.getOriginData();
    if (!res.length) {
      log_info('数据为空');
      this.setEmptyWithTitle();
      return;
    }
    const rowsArr = this.handleData(res);
    this.rows = rowsArr.length;
    this.init(false);
    this.setData(rowsArr);
  }
}

export default function ${functionName}(selectedRange: string[]) {
  return commonCrawlerFunc(selectedRange, ${className}, '${featureName}');
}
// 基于 frontend_monkey/src/demo/template/csv-demo.ts 生成
${commentLines}
// 菜单路径: ${menuPath}
// 文档来源: ${docPath}
`,
    };
  }

  if (profile.id === 'PHZJX') {
    return {
      functionName,
      className,
      content: `import { log_info } from '@/utils/common';
import CsvTableBase, { commonCrawlerFunc } from '@/utils/baseDanfo';
import request from '@/utils/request';

${renderPathHelpers(input.responseRowsPath)}

const FIELD_MAPPING = {
${mappingCode}
};

class ${className} extends CsvTableBase {
  get title() {
    return [${titleCode}];
  }

  get alias() {
    return this.title.map((title) => [title]);
  }

  get exception() {
    return [];
  }

  get ignore() {
    return [];
  }

  protected rows = 1;
  protected cols = this.title.length;
  protected times: string[] = [];

  constructor(date: string, sendToStorage: boolean, name: string) {
    super(date, sendToStorage, name);
  }

  async getOriginData() {
    return await request({
      url: '${requestUrl}',
      method: '${requestMethod}',
      headers: {
        currentRoute: '${menuPath || '/dashboard'}',
      },
      data: {
        sdate: this.date,
        edate: this.date,
        size: 9999,
        page: 1,
      },
    }).then((res: any) => {
      const rows = RESPONSE_ROWS_PATH ? getByPath(res, RESPONSE_ROWS_PATH) : res?.data?.list;
      return Array.isArray(rows) ? rows : [];
    });
  }

  handleData(data: Record<string, any>[]) {
    const result: string[][] = [];
    data.forEach((item: any) => {
      result.push(
        this.title.map((columnName) => {
          if (columnName === '日期') {
            return this.date;
          }
          const fieldKey = FIELD_MAPPING[columnName as keyof typeof FIELD_MAPPING];
          return getByPath(item, fieldKey) ?? '';
        })
      );
    });
    return result;
  }

${renderRowsSetter()}

  async work() {
    const res = await this.getOriginData();
    if (!res.length) {
      log_info('数据为空');
      this.setEmptyWithTitle();
      return;
    }
    const rowsArr = this.handleData(res);
    this.rows = rowsArr.length;
    this.init(false);
    this.setData(rowsArr);
  }
}

export default async function ${functionName}(selectedRange: string[]) {
  return commonCrawlerFunc(selectedRange, ${className}, '${featureName}');
}
// 基于 frontend_monkey/src/demo/template/csv-demo.ts 生成
${commentLines}
// 菜单路径: ${menuPath}
// 文档来源: ${docPath}
`,
    };
  }

  return {
      functionName,
      className,
      content: `import { log_info } from '@/utils/common';
import CsvTableBase, { commonCrawlerFunc } from '@/utils/baseDanfo';
import { InfoNode } from '@/utils/base';

${renderPathHelpers(input.responseRowsPath)}

const FIELD_MAPPING = {
${mappingCode}
};

class ${className} extends CsvTableBase {
  get title() {
    return [${titleCode}];
  }

  get alias() {
    return this.title.map((title) => [title]);
  }

  get ignore() {
    return [];
  }

  get exception() {
    return [];
  }

  protected rows = 1;
  protected cols = this.title.length;
  protected times: string[] = [];

  constructor(date: string, sendToStorage: boolean, csvName: string) {
    super(date, sendToStorage, csvName);
  }

  async getOriginData() {
    const topLabel = '${escapeSingleQuotes(input.menuPath.split('/')[0]?.trim() || '市场运营')}';
    const label = '${escapeSingleQuotes(input.menuPath.split('/').pop()?.trim() || input.featureName)}';
    const menuGuid = await InfoNode.getMenuGuid(topLabel, label);
    if (!menuGuid) {
      log_error('获取菜单 guid 失败', topLabel, label);
      return [];
    }
    return (await InfoNode.queryMenuData(topLabel, label, menuGuid, this.date, 5)) ?? [];
  }

  handleData(data: Record<string, any>[]) {
    const result: string[][] = [];
    data.forEach((item: any) => {
      result.push(
        this.title.map((columnName) => {
          if (columnName === '日期') {
            return this.date;
          }
          const fieldKey = FIELD_MAPPING[columnName as keyof typeof FIELD_MAPPING];
          return getByPath(item, fieldKey) ?? '';
        })
      );
    });
    return result;
  }

${renderRowsSetter()}

  async work() {
    const res = await this.getOriginData();
    if (!res.length) {
      log_info('数据为空');
      this.setEmptyWithTitle();
      return;
    }
    const rowsArr = this.handleData(res);
    this.rows = rowsArr.length;
    this.init(false);
    this.setData(rowsArr);
  }
}

export default function ${functionName}(selectedRange: string[]) {
  return commonCrawlerFunc(selectedRange, ${className}, '${featureName}');
}
// 基于 frontend_monkey/src/demo/template/csv-demo.ts 生成
${commentLines}
// 菜单路径: ${menuPath}
// 文档来源: ${docPath}
`,
  };
}

export function buildSpiderArtifact(input: GenerationInput, profile: PlatformProfile) {
  const preset = profile.id === 'PHZJX' ? getPhzjxPreset(input) : undefined;
  if (preset) {
    return buildPhzjxPresetSpiderArtifact(input, preset);
  }

  const { functionName, content } = buildGenericSpiderBody(input, profile);
  return {
    kind: 'spider' as const,
    path: `${profile.provinceDir}/spiderFunc/${functionName}.ts`,
    description: `建议新增 spiderFunc 文件到 ${profile.provinceDir}/spiderFunc`,
    content,
  };
}

export function buildSupportArtifacts(input: GenerationInput, profile: PlatformProfile): GeneratedArtifact[] {
  if (profile.id === 'PHZJX' && getPhzjxPreset(input)) {
    return [buildPhzjxSupportArtifact()];
  }
  return [];
}

export function buildSpiderIndexSnippet(input: GenerationInput, profile: PlatformProfile) {
  const preset = profile.id === 'PHZJX' ? getPhzjxPreset(input) : undefined;
  const functionName = preset
    ? preset.exportName
    : toIdentifier(input.featureName, [input.menuPath ?? '', input.requestUrl ?? '', ...input.responseFieldHints]);
  return {
    kind: 'spiderIndex' as const,
    path: profile.spiderIndexPath,
    description: '建议在 spiderFunc/index.ts 中增加 import 与导出项',
    content: `import ${functionName} from '${preset ? preset.importPath : `./${functionName}`}';\n\nexport default {\n  ${functionName},\n};\n`,
  };
}

export function buildOptionIndexSnippet(input: GenerationInput, profile: PlatformProfile) {
  const preset = profile.id === 'PHZJX' ? getPhzjxPreset(input) : undefined;
  const functionName = preset
    ? preset.exportName
    : toIdentifier(input.featureName, [input.menuPath ?? '', input.requestUrl ?? '', ...input.responseFieldHints]);
  const lines = [
    '{',
    `  name: '${escapeSingleQuotes(input.featureName)}',`,
    `  value: spiderFunc.${functionName},`,
  ];
  if (shouldIncludeDateRange(input.targetBucket)) {
    lines.push(`  dateRange: ${input.dateRangeHint},`);
  }
  lines.push('}');
  return {
    kind: 'optionIndex' as const,
    path: profile.optionIndexPath,
    description: `建议在 ${input.targetBucket} 中增加菜单注册项`,
    content: `${lines.join('\n')}\n`,
  };
}

function shouldIncludeDateRange(bucket: OptionBucket): boolean {
  return [
    'dailyDataOptions',
    'realTimeDataOptions',
    'privateDailyDataOptions',
    'privateGenerationDailyDataOptions',
    'privateConsumptionDailyDataOptions',
  ].includes(bucket);
}

export function getExportName(featureName: string, fallbacks: string[] = [], preset?: GenerationInput['generatorPreset']): string {
  const matchedPreset = preset ? phzjxSettlementPresets.find((item) => item.preset === preset) : undefined;
  return matchedPreset?.exportName ?? toIdentifier(featureName, fallbacks);
}
