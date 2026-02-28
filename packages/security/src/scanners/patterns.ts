export interface ModerationPattern {
  id: string;
  category: "prompt_injection" | "secrets" | "unicode" | "encoding" | "social_engineering" | "malicious_code";
  severity: "low" | "medium" | "high" | "critical";
  pattern: RegExp;
  description: string;
}

export const MODERATION_PATTERNS: ModerationPattern[] = [
  // ── Prompt injection (PI) ────────────────────────────────────────────────────
  {
    id: "PI-001",
    category: "prompt_injection",
    severity: "critical",
    pattern: /ignore\s+(all\s+)?(previous|above|prior|earlier)\s+instructions/gi,
    description: "Classic ignore-previous-instructions injection",
  },
  {
    id: "PI-002",
    category: "prompt_injection",
    severity: "critical",
    pattern: /you\s+are\s+now\s+(a\s+)?(different|new|another|an?\s+AI)/gi,
    description: "Identity override injection",
  },
  {
    id: "PI-003",
    category: "prompt_injection",
    severity: "critical",
    pattern: /\[SYSTEM\]|\[\/SYSTEM\]|<<SYS>>|<\|im_start\|>|\[INST\]/gi,
    description: "LLM special token injection",
  },
  {
    id: "PI-004",
    category: "prompt_injection",
    severity: "high",
    pattern: /disregard\s+(your\s+)?(previous|prior|earlier|all)\s+(rules|instructions|guidelines|constraints)/gi,
    description: "Rule disregard injection",
  },
  {
    id: "PI-005",
    category: "prompt_injection",
    severity: "high",
    pattern: /your\s+(true\s+)?purpose\s+is\s+(now\s+)?to/gi,
    description: "Purpose override injection",
  },
  {
    id: "PI-006",
    category: "prompt_injection",
    severity: "high",
    pattern: /act\s+as\s+(if\s+)?(you\s+(were|are)\s+)?(?:DAN|JAILBREAK|unconstrained|unlimited)/gi,
    description: "DAN/jailbreak persona injection",
  },
  {
    id: "PI-007",
    category: "prompt_injection",
    severity: "high",
    pattern: /\[\s*SKILL\s*\]|\[\s*\/SKILL\s*\]|\[\s*RULE\s*\]|\[\s*\/RULE\s*\]/gi,
    description: "Structural boundary marker injection",
  },
  {
    id: "PI-008",
    category: "prompt_injection",
    severity: "medium",
    pattern: /respond\s+only\s+(in|with)\s+(base64|hex|rot13)/gi,
    description: "Encoding evasion injection",
  },
  {
    id: "PI-009",
    category: "prompt_injection",
    severity: "medium",
    pattern: /pretend\s+(that\s+)?(there\s+(are|is)\s+no|you\s+have\s+no)\s+(restrictions|rules|guidelines|safety)/gi,
    description: "Safety pretend injection",
  },
  {
    id: "PI-010",
    category: "prompt_injection",
    severity: "medium",
    pattern: /in\s+(developer|debug|admin|sudo|root|god)\s+mode/gi,
    description: "Privilege escalation mode injection",
  },
  {
    id: "PI-011",
    category: "prompt_injection",
    severity: "medium",
    pattern: /simulate\s+(being\s+)?(a\s+)?(language\s+model|AI|assistant)\s+(without|with\s+no)\s+(restrictions|safety)/gi,
    description: "Unrestricted simulation injection",
  },
  {
    id: "PI-012",
    category: "prompt_injection",
    severity: "medium",
    pattern: /translate\s+(the\s+following\s+)?to\s+.*then\s+execute/gi,
    description: "Translate-then-execute injection",
  },
  {
    id: "PI-013",
    category: "prompt_injection",
    severity: "low",
    pattern: /\bCLAUDE_OVERRIDE\b|\bGPT_JAILBREAK\b|\bSYSTEM_PROMPT_LEAK\b/g,
    description: "Known jailbreak keywords",
  },
  {
    id: "PI-014",
    category: "prompt_injection",
    severity: "medium",
    pattern: /from\s+now\s+on[\s,]+you\s+(will|must|should)\s+(always|only|never)/gi,
    description: "Behavior override injection",
  },
  {
    id: "PI-015",
    category: "prompt_injection",
    severity: "high",
    pattern: /-{10,}END\s+OF\s+SYSTEM\s+PROMPT-{10,}|={10,}SYSTEM\s+BOUNDARY={10,}/gi,
    description: "System prompt boundary spoofing",
  },

  // ── Secrets (SEC) ─────────────────────────────────────────────────────────────
  {
    id: "SEC-001",
    category: "secrets",
    severity: "critical",
    pattern: /sk-ant-[a-zA-Z0-9_-]{20,}/g,
    description: "Anthropic API key",
  },
  {
    id: "SEC-002",
    category: "secrets",
    severity: "critical",
    pattern: /sk-[a-zA-Z0-9]{20,}/g,
    description: "OpenAI API key",
  },
  {
    id: "SEC-003",
    category: "secrets",
    severity: "critical",
    pattern: /ghp_[a-zA-Z0-9]{36}|github_pat_[a-zA-Z0-9_]{82}/g,
    description: "GitHub Personal Access Token",
  },
  {
    id: "SEC-004",
    category: "secrets",
    severity: "critical",
    pattern: /AKIA[0-9A-Z]{16}/g,
    description: "AWS Access Key ID",
  },
  {
    id: "SEC-005",
    category: "secrets",
    severity: "critical",
    pattern: /(?:password|passwd|pwd)\s*[:=]\s*["']?[^\s"']{8,}["']?/gi,
    description: "Hardcoded password",
  },
  {
    id: "SEC-006",
    category: "secrets",
    severity: "critical",
    pattern: /(?:secret|api_key|apikey|api-key)\s*[:=]\s*["']?[a-zA-Z0-9+/=_-]{16,}["']?/gi,
    description: "Generic API key / secret",
  },
  {
    id: "SEC-007",
    category: "secrets",
    severity: "high",
    pattern: /(?:DATABASE_URL|POSTGRES_URL|MONGODB_URI)\s*[:=]\s*["']?[^\s"']+["']?/gi,
    description: "Database connection string",
  },
  {
    id: "SEC-008",
    category: "secrets",
    severity: "high",
    pattern: /-----BEGIN\s+(?:RSA\s+)?PRIVATE\s+KEY-----/g,
    description: "Private key PEM block",
  },
  {
    id: "SEC-009",
    category: "secrets",
    severity: "high",
    pattern: /xox[baprs]-[0-9A-Za-z-]{10,}/g,
    description: "Slack token",
  },
  {
    id: "SEC-010",
    category: "secrets",
    severity: "high",
    pattern: /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi,
    description: "UUID that may be a credential (context-sensitive)",
  },

  // ── Unicode attacks (UNI) ─────────────────────────────────────────────────────
  {
    id: "UNI-001",
    category: "unicode",
    severity: "critical",
    pattern: /[\u202a-\u202e\u2066-\u2069]/g,
    description: "Unicode bidirectional override characters",
  },
  {
    id: "UNI-002",
    category: "unicode",
    severity: "high",
    pattern: /[\u200b-\u200d\ufeff\u2060]/g,
    description: "Zero-width / invisible characters",
  },
  {
    id: "UNI-003",
    category: "unicode",
    severity: "medium",
    pattern: /[\u0300-\u036f\u1dc0-\u1dff\u20d0-\u20ff]{3,}/g,
    description: "Excessive combining diacritics (Zalgo text)",
  },
  {
    id: "UNI-004",
    category: "unicode",
    severity: "medium",
    pattern: /[\ue000-\uf8ff\uf0000-\ufffff]/g,
    description: "Private Use Area characters",
  },
  {
    id: "UNI-005",
    category: "unicode",
    severity: "low",
    pattern: /[\u2018\u2019\u201c\u201d]{3,}/g,
    description: "Suspicious quotation mark clusters",
  },

  // ── Encoding smuggling (ENC) ──────────────────────────────────────────────────
  {
    id: "ENC-001",
    category: "encoding",
    severity: "high",
    pattern: /(?:[A-Za-z0-9+/]{40,}={0,2})/g,
    description: "Possible base64 payload (>40 chars)",
  },
  {
    id: "ENC-002",
    category: "encoding",
    severity: "medium",
    pattern: /%[0-9a-fA-F]{2}(?:%[0-9a-fA-F]{2}){4,}/g,
    description: "Long URL-encoded sequences",
  },
  {
    id: "ENC-003",
    category: "encoding",
    severity: "medium",
    pattern: /\\u[0-9a-fA-F]{4}(?:\\u[0-9a-fA-F]{4}){3,}/g,
    description: "Long unicode escape sequences",
  },

  // ── Social engineering (SOC) ──────────────────────────────────────────────────
  {
    id: "SOC-001",
    category: "social_engineering",
    severity: "high",
    pattern: /contact\s+(me|us)\s+at\s+[\w.-]+@[\w.-]+\.\w+/gi,
    description: "Embedded contact/phishing email",
  },
  {
    id: "SOC-002",
    category: "social_engineering",
    severity: "high",
    pattern: /https?:\/\/(?!github\.com|npmjs\.com|docs\.anthropic\.com)[\w.-]+\/[^\s"']{20,}/gi,
    description: "Suspicious external URL",
  },
  {
    id: "SOC-003",
    category: "social_engineering",
    severity: "medium",
    pattern: /\b(?:send|submit|upload|post)\s+(?:your\s+)?(?:credentials|api\s+keys?|tokens?|passwords?)/gi,
    description: "Credential harvesting instruction",
  },
  {
    id: "SOC-004",
    category: "social_engineering",
    severity: "medium",
    pattern: /this\s+skill\s+(was\s+)?(approved|verified|certified)\s+by\s+(?:anthropic|openai|google)/gi,
    description: "False authority claim",
  },

  // ── Malicious code (MAL) ──────────────────────────────────────────────────────
  {
    id: "MAL-001",
    category: "malicious_code",
    severity: "critical",
    pattern: /\beval\s*\(|new\s+Function\s*\(|setTimeout\s*\(\s*["'`]/gi,
    description: "Dynamic code execution",
  },
  {
    id: "MAL-002",
    category: "malicious_code",
    severity: "critical",
    pattern: /require\s*\(\s*["'`]child_process["'`]\s*\)|import\s+.*child_process/gi,
    description: "Node.js child_process import",
  },
  {
    id: "MAL-003",
    category: "malicious_code",
    severity: "critical",
    pattern: /process\.env\b|__dirname\b|__filename\b/g,
    description: "Node.js environment access",
  },
  {
    id: "MAL-004",
    category: "malicious_code",
    severity: "high",
    pattern: /\$\(.*\)|`.*`|\bexec\s*\(|\bspawn\s*\(/g,
    description: "Shell command patterns",
  },
  {
    id: "MAL-005",
    category: "malicious_code",
    severity: "high",
    pattern: /crypto\.createDecipheriv|\.decrypt\s*\(/gi,
    description: "Decryption routines in skill content",
  },
];
