import type { PlatformId } from './types.js';

export type PlatformWorkspaceConfig = {
  id: PlatformId;
  marketAliases: string[];
  defaultMarketId: string;
  defaultPlatformUrl: string;
};

export function getPlatformWorkspaceConfig(platformId: PlatformId): PlatformWorkspaceConfig {
  return {
    id: platformId,
    marketAliases: [platformId],
    defaultMarketId: platformId,
    defaultPlatformUrl: '',
  };
}
