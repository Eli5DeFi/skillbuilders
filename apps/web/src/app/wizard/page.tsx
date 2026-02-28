"use client";

import { useMemo } from "react";
import { fromPromise } from "xstate";
import { useMachine } from "@xstate/react";
import { wizardMachine } from "../../machines/wizard";
import type { SkillDomain } from "@skillbuilders/core/schema";

const API_URL = process.env["NEXT_PUBLIC_API_URL"] ?? "http://localhost:3001";

const DOMAINS: { value: SkillDomain; label: string; emoji: string }[] = [
  { value: "frontend", label: "Frontend", emoji: "🖥️" },
  { value: "backend", label: "Backend", emoji: "⚙️" },
  { value: "infrastructure", label: "Infrastructure", emoji: "☁️" },
  { value: "data", label: "Data", emoji: "📊" },
  { value: "security", label: "Security", emoji: "🔒" },
  { value: "mobile", label: "Mobile", emoji: "📱" },
  { value: "ml", label: "ML / AI", emoji: "🤖" },
  { value: "general", label: "General", emoji: "🔧" },
];

export default function WizardPage() {
  const machineWithActors = useMemo(() => wizardMachine.provide({
    actors: {
      startSession: fromPromise(async ({ input }: { input: { domain: SkillDomain; title: string; description: string } }) => {
        const res = await fetch(`${API_URL}/wizard/start`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify(input),
        });
        if (!res.ok) throw new Error("Failed to start wizard session");
        const data = await res.json() as { sessionId: string; question: string };
        return { sessionId: data.sessionId, firstQuestion: data.question };
      }),
      askQuestion: fromPromise(async ({ input }: { input: { sessionId: string; answer: string; questionCount: number } }) => {
        const res = await fetch(`${API_URL}/wizard/${input.sessionId}/step`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ answer: input.answer }),
        });
        if (!res.ok) throw new Error("Failed to get next question");
        const data = await res.json() as { question: string };
        return { question: data.question };
      }),
      generateDraft: fromPromise(async ({ input }: { input: { sessionId: string; answers: Record<string, string> } }) => {
        const res = await fetch(`${API_URL}/wizard/${input.sessionId}/generate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({}),
        });
        if (!res.ok) throw new Error("Failed to generate draft");
        const data = await res.json() as { draftContent: string };
        return { draftContent: data.draftContent };
      }),
      publishSkill: fromPromise(async ({ input }: { input: { content: string; sessionId: string } }) => {
        const titleMatch = /^title:\s*(.+)$/m.exec(input.content);
        const descMatch = /^description:\s*(.+)$/m.exec(input.content);
        const domainMatch = /^domain:\s*(.+)$/m.exec(input.content);

        const res = await fetch(`${API_URL}/skills`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            title: titleMatch?.[1]?.trim() ?? "Untitled Skill",
            description: descMatch?.[1]?.trim() ?? "A skill",
            domain: domainMatch?.[1]?.trim() ?? "general",
            tags: [],
            content: input.content,
            visibility: "public",
          }),
        });
        if (!res.ok) {
          const err = await res.json() as { error?: string };
          throw new Error(err.error ?? "Failed to publish");
        }
        const data = await res.json() as { skill: { id: string; slug: string } };
        return { skillId: data.skill.id, slug: data.skill.slug };
      }),
    },
  }), []);

  const [state, send] = useMachine(machineWithActors);

  return (
    <main className="min-h-screen bg-gray-950 text-gray-100 flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-2xl">
        <h1 className="text-3xl font-bold mb-2 text-white">Skill Builder</h1>
        <p className="text-gray-400 mb-8">
          Turn your team&apos;s expertise into a reusable AI agent skill.
        </p>

        {/* Progress indicator */}
        <WizardProgress state={state.value as string} />

        {/* Step: select domain */}
        {state.matches("selectDomain") && (
          <div>
            <h2 className="text-xl font-semibold mb-4">What domain does your skill cover?</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {DOMAINS.map((d) => (
                <button
                  key={d.value}
                  onClick={() => send({ type: "SELECT_DOMAIN", domain: d.value })}
                  className="flex flex-col items-center p-4 rounded-lg border border-gray-700 hover:border-blue-500 hover:bg-gray-800 transition-colors"
                >
                  <span className="text-2xl mb-1">{d.emoji}</span>
                  <span className="text-sm font-medium">{d.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Step: enter title */}
        {state.matches("enterTitle") && (
          <TitleStep
            domain={state.context.domain!}
            onSubmit={(title, description) =>
              send({ type: "SUBMIT_TITLE", title, description })
            }
          />
        )}

        {/* Step: loading */}
        {(state.matches("startingSession") ||
          state.matches("fetchingNextQuestion") ||
          state.matches("generatingDraft") ||
          state.matches("publishing")) && (
          <div className="flex items-center gap-3 text-gray-400">
            <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-500" />
            <span>
              {state.matches("generatingDraft") ? "Generating your skill..." : "Thinking..."}
            </span>
          </div>
        )}

        {/* Step: interview question */}
        {state.matches("askingQuestion") && state.context.currentQuestion && (
          <QuestionStep
            question={state.context.currentQuestion}
            questionCount={state.context.questionCount}
            onAnswer={(answer) => send({ type: "ANSWER_QUESTION", answer })}
          />
        )}

        {/* Step: review draft */}
        {(state.matches("reviewingDraft") || state.matches("confirmingPublish")) && (
          <DraftReviewStep
            content={state.context.draftContent ?? ""}
            confirming={state.matches("confirmingPublish")}
            onEdit={(content) => send({ type: "EDIT_DRAFT", content })}
            onRegenerate={() => send({ type: "REQUEST_REGENERATE" })}
            onApprove={() => send({ type: "APPROVE_DRAFT" })}
            onConfirm={() => send({ type: "CONFIRM_PUBLISH" })}
          />
        )}

        {/* Step: published */}
        {state.matches("published") && (
          <div className="text-center py-12">
            <div className="text-5xl mb-4">🎉</div>
            <h2 className="text-2xl font-bold mb-2">Skill Published!</h2>
            <p className="text-gray-400">
              Your skill is now available in the library for AI agents to use.
            </p>
          </div>
        )}

        {/* Error state */}
        {state.matches("error") && (
          <div className="bg-red-950 border border-red-700 rounded-lg p-4">
            <p className="text-red-300 mb-3">{state.context.error ?? "Something went wrong."}</p>
            <button
              onClick={() => send({ type: "RETRY" })}
              className="px-4 py-2 bg-red-700 hover:bg-red-600 rounded-md text-sm font-medium mr-2"
            >
              Retry
            </button>
            <button
              onClick={() => send({ type: "RESET" })}
              className="px-4 py-2 bg-gray-700 hover:bg-gray-600 rounded-md text-sm font-medium"
            >
              Start over
            </button>
          </div>
        )}
      </div>
    </main>
  );
}

function WizardProgress({ state }: { state: string }) {
  const steps = [
    "selectDomain",
    "enterTitle",
    "askingQuestion",
    "reviewingDraft",
    "published",
  ];
  const current = steps.indexOf(state);
  return (
    <div className="flex gap-2 mb-8">
      {steps.map((s, i) => (
        <div
          key={s}
          className={`h-1 flex-1 rounded-full transition-colors ${
            i <= current ? "bg-blue-500" : "bg-gray-700"
          }`}
        />
      ))}
    </div>
  );
}

function TitleStep({
  domain,
  onSubmit,
}: {
  domain: SkillDomain;
  onSubmit: (title: string, description: string) => void;
}) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        onSubmit(
          (fd.get("title") as string).trim(),
          (fd.get("description") as string).trim(),
        );
      }}
      className="space-y-4"
    >
      <div>
        <label className="block text-sm font-medium text-gray-300 mb-1">
          Skill title
        </label>
        <input
          name="title"
          required
          minLength={5}
          maxLength={120}
          placeholder={`e.g. ${domain} conventions at Acme Corp`}
          className="w-full px-4 py-2 bg-gray-800 border border-gray-700 rounded-md focus:ring-2 focus:ring-blue-500 outline-none"
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-gray-300 mb-1">
          Short description
        </label>
        <textarea
          name="description"
          required
          minLength={20}
          maxLength={500}
          rows={3}
          placeholder="What does this skill teach agents about your codebase?"
          className="w-full px-4 py-2 bg-gray-800 border border-gray-700 rounded-md focus:ring-2 focus:ring-blue-500 outline-none resize-none"
        />
      </div>
      <button
        type="submit"
        className="px-6 py-2 bg-blue-600 hover:bg-blue-500 rounded-md font-medium transition-colors"
      >
        Continue →
      </button>
    </form>
  );
}

function QuestionStep({
  question,
  questionCount,
  onAnswer,
}: {
  question: string;
  questionCount: number;
  onAnswer: (answer: string) => void;
}) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        onAnswer((fd.get("answer") as string).trim());
        e.currentTarget.reset();
      }}
      className="space-y-4"
    >
      <p className="text-xs text-gray-500 uppercase tracking-wide">
        Question {questionCount + 1}
      </p>
      <p className="text-lg font-medium text-white">{question}</p>
      <textarea
        name="answer"
        required
        rows={4}
        placeholder="Your answer..."
        className="w-full px-4 py-2 bg-gray-800 border border-gray-700 rounded-md focus:ring-2 focus:ring-blue-500 outline-none resize-none"
      />
      <button
        type="submit"
        className="px-6 py-2 bg-blue-600 hover:bg-blue-500 rounded-md font-medium transition-colors"
      >
        Next →
      </button>
    </form>
  );
}

function DraftReviewStep({
  content,
  confirming,
  onEdit,
  onRegenerate,
  onApprove,
  onConfirm,
}: {
  content: string;
  confirming: boolean;
  onEdit: (content: string) => void;
  onRegenerate: () => void;
  onApprove: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold">Review your skill</h2>
        {!confirming && (
          <button
            onClick={onRegenerate}
            className="text-sm text-gray-400 hover:text-white underline"
          >
            Regenerate
          </button>
        )}
      </div>
      <textarea
        value={content}
        onChange={(e) => onEdit(e.target.value)}
        rows={20}
        readOnly={confirming}
        className="w-full px-4 py-3 bg-gray-900 border border-gray-700 rounded-md font-mono text-sm focus:ring-2 focus:ring-blue-500 outline-none resize-none"
      />
      <div className="flex gap-3">
        {!confirming ? (
          <button
            onClick={onApprove}
            className="px-6 py-2 bg-green-700 hover:bg-green-600 rounded-md font-medium transition-colors"
          >
            Looks good →
          </button>
        ) : (
          <button
            onClick={onConfirm}
            className="px-6 py-2 bg-green-600 hover:bg-green-500 rounded-md font-medium transition-colors"
          >
            Publish skill
          </button>
        )}
      </div>
    </div>
  );
}
