"use client";

import { useState } from "react";

interface CopyButtonProps {
  content: string;
  label?: string;
  size?: "sm" | "md";
}

export function CopyButton({ content, label = "Copy", size = "md" }: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const sizeClass =
    size === "sm"
      ? "px-3 py-2 text-xs"
      : "px-4 py-2 text-sm";

  return (
    <button
      onClick={handleCopy}
      className={`${sizeClass} bg-blue-700 hover:bg-blue-600 rounded-lg font-medium transition-colors whitespace-nowrap`}
    >
      {copied ? "Copied!" : label}
    </button>
  );
}
