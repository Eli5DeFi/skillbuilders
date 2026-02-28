import Link from "next/link";

export default function HomePage() {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center p-6">
      <h1 className="text-5xl font-bold mb-4 text-white">Skill Builders</h1>
      <p className="text-xl text-gray-400 mb-12 text-center max-w-xl">
        Create reusable skills that teach AI agents your team&apos;s coding conventions.
      </p>
      <div className="flex gap-4">
        <Link
          href="/wizard"
          className="px-8 py-3 bg-blue-600 hover:bg-blue-500 rounded-lg font-semibold text-lg transition-colors"
        >
          Build a skill
        </Link>
        <Link
          href="/library"
          className="px-8 py-3 bg-gray-800 hover:bg-gray-700 rounded-lg font-semibold text-lg transition-colors border border-gray-700"
        >
          Browse library
        </Link>
      </div>
    </main>
  );
}
