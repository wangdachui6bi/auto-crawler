import type { PlatformProfile } from '../../shared/types.js';

export const platformProfiles: PlatformProfile[] = [
  {
    id: 'PHDJS',
    name: '江苏电力交易中心',
    provinceDir: 'src/province/PHDJS',
    spiderIndexPath: 'src/province/PHDJS/spiderFunc/index.ts',
    optionIndexPath: 'src/province/PHDJS/index.ts',
    summary: '适合信息披露类菜单，优先走真实菜单和 getData 内容解析。',
    menuDiscovery: [
      '先确认需求里的菜单路径是否进入新页面。',
      '优先核对真实接口，再决定是 HTML 表格解析还是动态表格模式。',
      '日期列必须是第一列，并统一使用 this.date。',
    ],
    implementationPattern: [
      '优先使用 InfoNode + CsvTableBase。',
      '输出字段要去单位后缀。',
      '如果表头是时间槽，按需求决定是否转成长表。',
    ],
    validationChecklist: [
      '至少验证一份真实响应。',
      '确认 日期 列排在第一位。',
      '区分空数据与解析失败。',
    ],
  },
  {
    id: 'PHBSD',
    name: '山东现货交易平台',
    provinceDir: 'src/province/PHBSD',
    spiderIndexPath: 'src/province/PHBSD/spiderFunc/index.ts',
    optionIndexPath: 'src/province/PHBSD/index.ts',
    summary: '新架构页面优先识别 routerMenu、X-Web-Path 和真实请求结构。',
    menuDiscovery: [
      '先从根平台进入 现货交易系统-新架构。',
      '先拿 getRouterMenuTree，再拼接 X-Web-Path。',
      '真实请求字段优先于经验猜测。',
    ],
    implementationPattern: [
      '新架构优先使用 getXWebPath、sdGmRequest、getMemberId。',
      '默认用 CsvTableBase + commonCrawlerFunc。',
      '输出字段去单位，日期列始终第一。',
    ],
    validationChecklist: [
      '核对输出字段都能映射到真实返回值。',
      '确认账号维度场景是否需要 getMemberId 文件名。',
      '如果全量 typecheck 有旧问题，要标清和新代码是否相关。',
    ],
  },
  {
    id: 'PHZJX',
    name: '江西电力交易平台',
    provinceDir: 'src/province/PHZJX',
    spiderIndexPath: 'src/province/PHZJX/spiderFunc/index.ts',
    optionIndexPath: 'src/province/PHZJX/index.ts',
    summary: '面向江西私有结算和查询页面，保留平台专属字段映射空间。',
    menuDiscovery: [
      '先确认页面入口和真实菜单路径。',
      '优先记录请求 URL、请求体和关键响应字段。',
      '对私有页面保留登录态和权限差异提示。',
    ],
    implementationPattern: [
      '按单功能单文件组织 spiderFunc。',
      '提取通用字段映射，避免硬编码中文表头。',
      '保留日期、单位清洗和注册导出规则。',
    ],
    validationChecklist: [
      '至少准备一份真实样本做字段对照。',
      '确认导出、注册和菜单显示名一致。',
      '标明需要补充的真实接口信息。',
    ],
  },
];

export function getPlatformProfile(platformId: PlatformProfile['id']): PlatformProfile {
  const profile = platformProfiles.find((item) => item.id === platformId);
  if (!profile) {
    throw new Error(`Unsupported platform: ${platformId}`);
  }

  return profile;
}
