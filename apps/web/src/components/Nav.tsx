import Link from "next/link";

export function Nav() {
  return (
    <header className="border-b border-gray-800 bg-gray-950/80 backdrop-blur-sm sticky top-0 z-50">
      <div className="max-w-6xl mx-auto px-6 h-14 flex items-center justify-between">
        <Link href="/" className="font-bold text-white text-lg tracking-tight hover:text-gray-200 transition-colors">
          Skill Builders
        </Link>
        <nav className="flex items-center gap-6">
          <Link
            href="/library"
            className="text-sm text-gray-400 hover:text-white transition-colors"
          >
            Library
          </Link>
          <Link
            href="/wizard"
            className="px-4 py-1.5 bg-blue-600 hover:bg-blue-500 rounded-md text-sm font-medium transition-colors"
          >
            Build a skill
          </Link>
        </nav>
      </div>
    </header>
  );
}
