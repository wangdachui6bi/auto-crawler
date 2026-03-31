import type { PlatformId, PlatformProfile } from '../../shared/types.js';

export function getPlatformProfile(platformId: PlatformId): PlatformProfile {
  return {
    id: platformId,
    name: platformId,
    provinceDir: `src/province/${platformId}`,
    spiderIndexPath: `src/province/${platformId}/spiderFunc/index.ts`,
    optionIndexPath: `src/province/${platformId}/index.ts`,
    summary: '',
    menuDiscovery: [],
    implementationPattern: [],
    validationChecklist: [],
  };
}
