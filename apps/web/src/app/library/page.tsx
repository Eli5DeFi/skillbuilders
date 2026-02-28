import Link from "next/link";

const API_URL = process.env["API_URL"] ?? "http://localhost:3001";

interface Skill {
  id: string;
  slug: string;
  title: string;
  description: string;
  domain: string;
  tags: string[];
  version: string;
  downloadCount: number;
  publishedAt: string | null;
}

async function getSkills(domain?: string): Promise<Skill[]> {
  const params = new URLSearchParams({ limit: "20" });
  if (domain) params.set("domain", domain);
  const res = await fetch(`${API_URL}/skills?${params}`, { next: { revalidate: 60 } });
  if (!res.ok) return [];
  const data = await res.json() as { skills: Skill[] };
  return data.skills;
}

export default async function LibraryPage({
  searchParams,
}: {
  searchParams: Promise<{ domain?: string }>;
}) {
  const { domain } = await searchParams;
  const skills = await getSkills(domain);

  const DOMAINS = ["frontend", "backend", "infrastructure", "data", "security", "mobile", "ml", "general"];

  return (
    <main className="min-h-screen p-6 max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl font-bold text-white">Skill Library</h1>
          <p className="text-gray-400 mt-1">Browse community-created AI agent skills</p>
        </div>
        <Link href="/wizard" className="px-5 py-2 bg-blue-600 hover:bg-blue-500 rounded-lg font-medium text-sm transition-colors">
          + Create Skill
        </Link>
      </div>

      {/* Domain filter */}
      <div className="flex gap-2 flex-wrap mb-6">
        <Link
          href="/library"
          className={`px-3 py-1 rounded-full text-sm font-medium transition-colors ${!domain ? "bg-gray-200 text-gray-900" : "bg-gray-800 text-gray-400 hover:bg-gray-700"}`}
        >
          All
        </Link>
        {DOMAINS.map((d) => (
          <Link
            key={d}
            href={`/library?domain=${d}`}
            className={`px-3 py-1 rounded-full text-sm font-medium capitalize transition-colors ${domain === d ? "bg-blue-600 text-white" : "bg-gray-800 text-gray-400 hover:bg-gray-700"}`}
          >
            {d}
          </Link>
        ))}
      </div>

      {skills.length === 0 ? (
        <div className="text-center py-20 text-gray-500">
          <p className="text-lg mb-4">No skills published yet.</p>
          <Link href="/wizard" className="text-blue-400 hover:underline">
            Be the first to create one &rarr;
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {skills.map((skill) => (
            <SkillCard key={skill.id} skill={skill} />
          ))}
        </div>
      )}
    </main>
  );
}

function SkillCard({ skill }: { skill: Skill }) {
  return (
    <Link
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      href={`/skills/${skill.slug}` as any}
      className="block bg-gray-900 border border-gray-800 rounded-xl p-5 hover:border-gray-600 transition-colors"
    >
      <div className="flex items-start justify-between mb-3">
        <span className="px-2 py-0.5 rounded text-xs font-medium capitalize bg-gray-800 text-gray-300">
          {skill.domain}
        </span>
        <span className="text-xs text-gray-500">{skill.downloadCount} uses</span>
      </div>
      <h3 className="font-semibold text-white mb-1 line-clamp-1">{skill.title}</h3>
      <p className="text-sm text-gray-400 line-clamp-2 mb-4">{skill.description}</p>
      <div className="flex items-center gap-2 flex-wrap">
        {skill.tags.slice(0, 3).map((tag) => (
          <span key={tag} className="text-xs text-gray-500 bg-gray-800 px-2 py-0.5 rounded">
            #{tag}
          </span>
        ))}
      </div>
    </Link>
  );
}
