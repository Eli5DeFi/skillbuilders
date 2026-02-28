import { simpleGit, type SimpleGit } from "simple-git";

export interface CommitSummary {
  hash: string;
  date: string;
  message: string;
  files: string[];
}

export interface CoupledModulePair {
  from: string;
  to: string;
  coChangeCount: number;
}

/**
 * Fetch commit history for a repo (file paths only — no diffs, no content).
 * Limited to maxCommits to keep analysis bounded.
 */
export async function getCommitHistory(
  repoPath: string,
  maxCommits = 500,
): Promise<CommitSummary[]> {
  const git: SimpleGit = simpleGit(repoPath);

  // --name-only gives file list per commit without diffs
  const log = await git.raw([
    "log",
    `--max-count=${maxCommits}`,
    "--name-only",
    "--pretty=format:COMMIT:%H|%aI|%s",
    "--no-merges",
  ]);

  return parseGitLog(log);
}

function parseGitLog(raw: string): CommitSummary[] {
  const commits: CommitSummary[] = [];
  let current: CommitSummary | null = null;

  for (const line of raw.split("\n")) {
    if (line.startsWith("COMMIT:")) {
      if (current) commits.push(current);
      const parts = line.slice(7).split("|");
      current = {
        hash: parts[0] ?? "",
        date: parts[1] ?? "",
        message: parts[2] ?? "",
        files: [],
      };
    } else if (line.trim() && current) {
      current.files.push(line.trim());
    }
  }

  if (current) commits.push(current);
  return commits;
}

/**
 * Build a co-change matrix: which files are committed together frequently.
 * Returns pairs sorted by co-change frequency (highest first).
 */
export function buildCouplingMatrix(
  commits: CommitSummary[],
  minCoChanges = 3,
  topN = 20,
): CoupledModulePair[] {
  const matrix = new Map<string, number>();

  for (const commit of commits) {
    const files = commit.files.filter((f) => !isIgnoredFile(f));

    for (let i = 0; i < files.length; i++) {
      for (let j = i + 1; j < files.length; j++) {
        const a = files[i];
        const b = files[j];
        if (!a || !b) continue;
        // Canonical key: always alpha-sorted to avoid duplicate pairs
        const key = a < b ? `${a}\0${b}` : `${b}\0${a}`;
        matrix.set(key, (matrix.get(key) ?? 0) + 1);
      }
    }
  }

  return Array.from(matrix.entries())
    .filter(([, count]) => count >= minCoChanges)
    .sort((a, b) => b[1] - a[1])
    .slice(0, topN)
    .map(([key, count]) => {
      const [from, to] = key.split("\0") as [string, string];
      return { from, to, coChangeCount: count };
    });
}

function isIgnoredFile(file: string): boolean {
  return (
    file.endsWith(".lock") ||
    file.endsWith(".sum") ||
    file.includes("node_modules/") ||
    file.includes(".git/") ||
    file.startsWith("dist/") ||
    file.startsWith("build/")
  );
}
