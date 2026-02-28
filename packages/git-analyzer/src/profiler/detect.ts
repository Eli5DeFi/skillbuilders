import { extname, basename } from "node:path";

export interface LanguageStat {
  name: string;
  fileCount: number;
  percentage: number;
}

export interface FrameworkDetection {
  name: string;
  confidence: "definite" | "probable";
  detectedBy: string;
}

const EXTENSION_LANGUAGE_MAP: Record<string, string> = {
  ".ts": "TypeScript",
  ".tsx": "TypeScript",
  ".mts": "TypeScript",
  ".js": "JavaScript",
  ".jsx": "JavaScript",
  ".mjs": "JavaScript",
  ".cjs": "JavaScript",
  ".py": "Python",
  ".rs": "Rust",
  ".go": "Go",
  ".java": "Java",
  ".kt": "Kotlin",
  ".swift": "Swift",
  ".rb": "Ruby",
  ".php": "PHP",
  ".cs": "C#",
  ".cpp": "C++",
  ".c": "C",
  ".zig": "Zig",
  ".ex": "Elixir",
  ".exs": "Elixir",
  ".elm": "Elm",
  ".clj": "Clojure",
  ".scala": "Scala",
  ".dart": "Dart",
};

interface FrameworkSignature {
  name: string;
  files?: string[];       // exact filename matches
  depKeys?: string[];     // keys to look for in package.json dependencies
  dirPatterns?: string[]; // directories that must exist
}

const FRAMEWORK_SIGNATURES: FrameworkSignature[] = [
  { name: "Next.js", depKeys: ["next"] },
  { name: "React", depKeys: ["react", "react-dom"] },
  { name: "Vue", depKeys: ["vue"] },
  { name: "Svelte", depKeys: ["svelte"] },
  { name: "Angular", depKeys: ["@angular/core"] },
  { name: "Hono", depKeys: ["hono"] },
  { name: "Express", depKeys: ["express"] },
  { name: "Fastify", depKeys: ["fastify"] },
  { name: "NestJS", depKeys: ["@nestjs/core"] },
  { name: "Django", files: ["manage.py", "settings.py"] },
  { name: "FastAPI", files: ["main.py"], depKeys: ["fastapi"] },
  { name: "Rails", files: ["Gemfile", "config/routes.rb"] },
  { name: "Laravel", files: ["artisan", "composer.json"] },
  { name: "Actix-web", files: ["Cargo.toml"] },
  { name: "Axum", files: ["Cargo.toml"] },
  { name: "Gin", files: ["go.mod"] },
  { name: "Terraform", dirPatterns: ["terraform", "infra/terraform"] },
  { name: "Pulumi", files: ["Pulumi.yaml", "Pulumi.yml"] },
  { name: "Docker", files: ["Dockerfile", "docker-compose.yml", "docker-compose.yaml"] },
  { name: "Kubernetes", dirPatterns: ["k8s", "kubernetes", "manifests"] },
  { name: "Drizzle ORM", depKeys: ["drizzle-orm"] },
  { name: "Prisma", depKeys: ["@prisma/client"] },
  { name: "XState", depKeys: ["xstate"] },
  { name: "tRPC", depKeys: ["@trpc/server", "@trpc/client"] },
  { name: "Turborepo", depKeys: ["turbo"] },
];

/**
 * Detect languages from a list of relative file paths.
 */
export function detectLanguages(filePaths: string[]): LanguageStat[] {
  const counts = new Map<string, number>();

  for (const fp of filePaths) {
    const ext = extname(fp).toLowerCase();
    const lang = EXTENSION_LANGUAGE_MAP[ext];
    if (lang) {
      counts.set(lang, (counts.get(lang) ?? 0) + 1);
    }
  }

  const total = filePaths.length;
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([name, fileCount]) => ({
      name,
      fileCount,
      percentage: (fileCount / total) * 100,
    }));
}

/**
 * Detect frameworks from file tree + optional package.json content.
 * Never reads file bodies — only checks existence of key filenames/dirs.
 */
export function detectFrameworks(
  filePaths: string[],
  packageJsonDeps: Record<string, string> = {},
): FrameworkDetection[] {
  const fileSet = new Set(filePaths.map((f) => f.toLowerCase()));
  const dirSet = new Set(
    filePaths.map((f) => f.split("/")[0]?.toLowerCase() ?? ""),
  );

  const detections: FrameworkDetection[] = [];

  for (const sig of FRAMEWORK_SIGNATURES) {
    let matched = false;
    let detectedBy = "";

    if (sig.depKeys) {
      for (const dep of sig.depKeys) {
        if (dep in packageJsonDeps) {
          matched = true;
          detectedBy = `dependency: ${dep}`;
          break;
        }
      }
    }

    if (!matched && sig.files) {
      for (const file of sig.files) {
        if (fileSet.has(file.toLowerCase())) {
          matched = true;
          detectedBy = `file: ${file}`;
          break;
        }
      }
    }

    if (!matched && sig.dirPatterns) {
      for (const dir of sig.dirPatterns) {
        if (dirSet.has(dir.toLowerCase())) {
          matched = true;
          detectedBy = `directory: ${dir}`;
          break;
        }
      }
    }

    if (matched) {
      detections.push({
        name: sig.name,
        confidence: sig.depKeys ? "definite" : "probable",
        detectedBy,
      });
    }
  }

  return detections;
}
