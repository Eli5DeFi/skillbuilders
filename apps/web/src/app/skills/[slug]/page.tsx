import Link from "next/link";
import { notFound } from "next/navigation";
import { CopyButton } from "./CopyButton";

const API_URL = process.env["API_URL"] ?? "http://localhost:3001";

interface SkillDetail {
  id: string;
  slug: string;
  title: string;
  description: string;
  domain: string;
  tags: string[];
  version: string;
  downloadCount: number;
  publishedAt: string | null;
  storageKey: string;
  contentHash: string;
}

async function getSkill(slug: string): Promise<SkillDetail | null> {
  const res = await fetch(`${API_URL}/skills/${slug}`, { next: { revalidate: 60 } });
  if (res.status === 404) return null;
  if (!res.ok) return null;
  return res.json() as Promise<SkillDetail>;
}

async function getSkillContent(slug: string): Promise<string | null> {
  const res = await fetch(`${API_URL}/skills/${slug}/content`, { next: { revalidate: 60 } });
  if (!res.ok) return null;
  const data = await res.json() as { content: string };
  return data.content;
}

const DOMAIN_EMOJI: Record<string, string> = {
  frontend: "🖥️",
  backend: "⚙️",
  infrastructure: "☁️",
  data: "📊",
  security: "🔒",
  mobile: "📱",
  ml: "🤖",
  general: "🔧",
};

export default async function SkillDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [skill, content] = await Promise.all([getSkill(slug), getSkillContent(slug)]);

  if (!skill) notFound();

  const emoji = DOMAIN_EMOJI[skill.domain] ?? "🔧";
  const publishedDate = skill.publishedAt
    ? new Date(skill.publishedAt).toLocaleDateString("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : null;

  return (
    <main className="min-h-screen p-6 max-w-4xl mx-auto">
      {/* Breadcrumb */}
      <nav className="text-sm text-gray-500 mb-6">
        <Link href="/library" className="hover:text-gray-300 transition-colors">
          Library
        </Link>
        <span className="mx-2">/</span>
        <span className="text-gray-300">{skill.title}</span>
      </nav>

      {/* Header */}
      <div className="mb-8">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <div className="flex items-center gap-3 mb-2">
              <span
                className="px-2.5 py-1 rounded-md text-sm font-medium capitalize bg-gray-800 text-gray-300 flex items-center gap-1.5"
              >
                <span>{emoji}</span>
                {skill.domain}
              </span>
              <span className="text-xs text-gray-500 font-mono">v{skill.version}</span>
            </div>
            <h1 className="text-3xl font-bold text-white mb-3">{skill.title}</h1>
            <p className="text-gray-400 max-w-2xl">{skill.description}</p>
          </div>

          {/* Actions */}
          <div className="flex gap-2 shrink-0">
            {content && <CopyButton content={content} />}
            {content && (
              <a
                href={`data:text/markdown;charset=utf-8,${encodeURIComponent(content)}`}
                download={`${skill.slug}.skill.md`}
                className="px-4 py-2 bg-gray-800 hover:bg-gray-700 border border-gray-700 rounded-lg text-sm font-medium transition-colors"
              >
                Download .skill.md
              </a>
            )}
          </div>
        </div>

        {/* Meta row */}
        <div className="flex items-center gap-4 mt-4 text-sm text-gray-500">
          <span>{skill.downloadCount.toLocaleString()} uses</span>
          {publishedDate && <span>Published {publishedDate}</span>}
        </div>

        {/* Tags */}
        {skill.tags.length > 0 && (
          <div className="flex gap-2 flex-wrap mt-4">
            {skill.tags.map((tag) => (
              <span
                key={tag}
                className="px-2 py-0.5 bg-gray-800 text-gray-400 text-xs rounded"
              >
                #{tag}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Skill content */}
      {content ? (
        <div className="bg-gray-900 border border-gray-800 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-medium text-gray-400 uppercase tracking-wide">
              Skill Content
            </h2>
            <span className="text-xs text-gray-600 font-mono">.skill.md</span>
          </div>
          <pre className="text-sm text-gray-300 whitespace-pre-wrap break-words font-mono leading-relaxed overflow-auto max-h-[70vh]">
            {content}
          </pre>
        </div>
      ) : (
        <div className="bg-gray-900 border border-gray-800 rounded-xl p-6 text-center text-gray-500">
          Skill content unavailable.
        </div>
      )}

      {/* CLI install hint */}
      <div className="mt-6 bg-gray-900 border border-gray-800 rounded-xl p-5">
        <p className="text-sm text-gray-400 mb-2">Use this skill in your project:</p>
        <div className="flex items-center gap-2">
          <code className="flex-1 font-mono text-sm text-green-400 bg-black/50 px-3 py-2 rounded">
            skillbuilders install {skill.slug}
          </code>
          <CopyButton content={`skillbuilders install ${skill.slug}`} label="Copy" size="sm" />
        </div>
      </div>
    </main>
  );
}
