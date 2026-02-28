/** Allowlisted analysis payload — the only data that may be sent to the LLM from CLI mode. */
export interface AnalysisPayload {
  repoName: string;
  fileCount: number;
  commitCount: number;
  languages: Array<{ name: string; percentage: number }>;
  frameworks: string[];
  patterns: Array<{
    name: string;
    description: string;
    occurrences: number;
  }>;
  coupledModules: Array<{
    from: string;
    to: string;
    coChangeCount: number;
  }>;
}
