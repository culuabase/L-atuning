import versionMeta from './version.json';

const EXPORT_COUNTER_KEY = 'luatuning_export_build_counter_v1';

export interface VersionInfo {
  appName: string;
  slug: string;
  version: string;
  exportBuild: number;
  tag: string; // e.g. "v1.1.0-b001"
}

export function getAppVersion(): string {
  return versionMeta.version;
}

export function getCurrentExportBuild(): number {
  try {
    const raw = window.localStorage.getItem(EXPORT_COUNTER_KEY);
    const parsed = raw ? parseInt(raw, 10) : 0;
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

export function formatBuildTag(version: string, buildNum: number): string {
  const padded = String(Math.max(1, buildNum)).padStart(3, '0');
  return `v${version}-b${padded}`;
}

export function peekVersionInfo(): VersionInfo {
  const build = Math.max(1, getCurrentExportBuild() + 1);
  return {
    appName: versionMeta.appName,
    slug: versionMeta.slug,
    version: versionMeta.version,
    exportBuild: build,
    tag: formatBuildTag(versionMeta.version, build),
  };
}

/**
 * Increments the persisted export counter and returns the new versioned build info.
 * Every WAV bounce or Cubase VST3/ARA 2 ZIP download receives a strictly increasing build number.
 */
export function consumeNextExportVersion(): VersionInfo {
  const nextBuild = getCurrentExportBuild() + 1;
  try {
    window.localStorage.setItem(EXPORT_COUNTER_KEY, String(nextBuild));
  } catch {
    // Ignore storage quota errors in restricted sandboxes
  }
  return {
    appName: versionMeta.appName,
    slug: versionMeta.slug,
    version: versionMeta.version,
    exportBuild: nextBuild,
    tag: formatBuildTag(versionMeta.version, nextBuild),
  };
}
