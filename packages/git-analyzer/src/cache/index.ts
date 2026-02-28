import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { AnalysisPayload } from "@skillbuilders/ai";

const CACHE_VERSION = 1;

interface CacheEntry {
  version: number;
  repoHash: string;
  payload: AnalysisPayload;
  cachedAt: string;
}

/**
 * Incremental cache for repo analysis results.
 * Cache key is a hash of the repo's file tree + last commit hash,
 * so any change to the repo invalidates the cache.
 */
export class AnalysisCache {
  private readonly cacheDir: string;

  constructor(cacheDir: string) {
    this.cacheDir = cacheDir;
  }

  private cacheKey(repoHash: string): string {
    return join(this.cacheDir, `${repoHash}.json`);
  }

  async get(repoHash: string): Promise<AnalysisPayload | null> {
    try {
      const raw = await readFile(this.cacheKey(repoHash), "utf8");
      const entry: CacheEntry = JSON.parse(raw) as CacheEntry;
      if (entry.version !== CACHE_VERSION || entry.repoHash !== repoHash) {
        return null;
      }
      return entry.payload;
    } catch {
      return null;
    }
  }

  async set(repoHash: string, payload: AnalysisPayload): Promise<void> {
    await mkdir(this.cacheDir, { recursive: true });
    const entry: CacheEntry = {
      version: CACHE_VERSION,
      repoHash,
      payload,
      cachedAt: new Date().toISOString(),
    };
    await writeFile(this.cacheKey(repoHash), JSON.stringify(entry, null, 2), "utf8");
  }

  /**
   * Compute a cache key from the list of file paths + their sizes + last commit hash.
   * This is fast (no file reads) and changes any time the tree changes.
   */
  static computeRepoHash(filePaths: string[], fileSizes: number[], lastCommitHash: string): string {
    const h = createHash("sha256");
    h.update(lastCommitHash);
    for (let i = 0; i < filePaths.length; i++) {
      h.update(`${filePaths[i] ?? ""}:${fileSizes[i] ?? 0}\n`);
    }
    return h.digest("hex").slice(0, 16);
  }
}
