import type { PlatformId } from './types.js';

export type PlatformWorkspaceConfig = {
  id: PlatformId;
  marketAliases: string[];
  defaultMarketId: string;
  defaultPlatformUrl: string;
};

export const platformWorkspaceConfigs: PlatformWorkspaceConfig[] = [
  {
    id: 'PHDJS',
    marketAliases: ['PHDJS'],
    defaultMarketId: 'PHDJS',
    defaultPlatformUrl: 'https://www.jspec.com.cn',
  },
  {
    id: 'PHBSD',
    marketAliases: ['PHBSD'],
    defaultMarketId: 'PHBSD',
    defaultPlatformUrl: 'https://pmos.sd.sgcc.com.cn',
  },
  {
    id: 'PHZJX',
    marketAliases: ['PHZJX'],
    defaultMarketId: 'PHZJX',
    defaultPlatformUrl: 'https://pmos.jx.sgcc.com.cn',
  },
];

export function getPlatformWorkspaceConfig(platformId: PlatformId): PlatformWorkspaceConfig {
  const config = platformWorkspaceConfigs.find((item) => item.id === platformId);
  if (!config) {
    throw new Error(`Unsupported platform workspace config: ${platformId}`);
  }
  return config;
}
