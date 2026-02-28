import { setup, assign, fromPromise } from "xstate";
import type { SkillDomain } from "@skillbuilders/core/schema";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface WizardContext {
  sessionId: string | null;
  domain: SkillDomain | null;
  title: string;
  description: string;
  answers: Record<string, string>;
  currentQuestion: string | null;
  questionCount: number;
  draftContent: string | null;
  previewContent: string | null;
  error: string | null;
}

export type WizardEvent =
  | { type: "SELECT_DOMAIN"; domain: SkillDomain }
  | { type: "SUBMIT_TITLE"; title: string; description: string }
  | { type: "ANSWER_QUESTION"; answer: string }
  | { type: "REQUEST_REGENERATE" }
  | { type: "APPROVE_DRAFT" }
  | { type: "EDIT_DRAFT"; content: string }
  | { type: "CONFIRM_PUBLISH" }
  | { type: "RETRY" }
  | { type: "RESET" };

// ── Reset context ─────────────────────────────────────────────────────────────

const INITIAL_CONTEXT: WizardContext = {
  sessionId: null,
  domain: null,
  title: "",
  description: "",
  answers: {},
  currentQuestion: null,
  questionCount: 0,
  draftContent: null,
  previewContent: null,
  error: null,
};

// ── Actor stubs (implementations injected via machine.provide()) ──────────────

const startSessionActor = fromPromise(
  async (_: { input: { domain: SkillDomain; title: string; description: string } }): Promise<{ sessionId: string; firstQuestion: string }> => {
    throw new Error("startSessionActor must be provided");
  },
);

const askQuestionActor = fromPromise(
  async (_: { input: { sessionId: string; answer: string; questionCount: number } }): Promise<{ question: string }> => {
    throw new Error("askQuestionActor must be provided");
  },
);

const generateDraftActor = fromPromise(
  async (_: { input: { sessionId: string; answers: Record<string, string> } }): Promise<{ draftContent: string }> => {
    throw new Error("generateDraftActor must be provided");
  },
);

const publishSkillActor = fromPromise(
  async (_: { input: { content: string; sessionId: string } }): Promise<{ skillId: string; slug: string }> => {
    throw new Error("publishSkillActor must be provided");
  },
);

// ── Machine ───────────────────────────────────────────────────────────────────

export const wizardMachine = setup({
  types: {
    context: {} as WizardContext,
    events: {} as WizardEvent,
  },
  guards: {
    hasEnoughAnswers: ({ context }) => context.questionCount >= 4,
  },
  actors: {
    startSession: startSessionActor,
    askQuestion: askQuestionActor,
    generateDraft: generateDraftActor,
    publishSkill: publishSkillActor,
  },
}).createMachine({
  id: "wizard",
  initial: "selectDomain",
  context: INITIAL_CONTEXT,

  states: {
    selectDomain: {
      on: {
        SELECT_DOMAIN: {
          target: "enterTitle",
          actions: assign({ domain: ({ event }) => event.domain }),
        },
      },
    },

    enterTitle: {
      on: {
        SUBMIT_TITLE: {
          target: "startingSession",
          actions: assign({
            title: ({ event }) => event.title,
            description: ({ event }) => event.description,
          }),
        },
      },
    },

    startingSession: {
      invoke: {
        src: "startSession",
        input: ({ context }) => ({ domain: context.domain!, title: context.title, description: context.description }),
        onDone: {
          target: "askingQuestion",
          actions: assign({
            sessionId: ({ event }) => event.output.sessionId,
            currentQuestion: ({ event }) => event.output.firstQuestion,
          }),
        },
        onError: {
          target: "error",
          actions: assign({ error: ({ event }) => String(event.error) }),
        },
      },
    },

    askingQuestion: {
      on: {
        ANSWER_QUESTION: [
          {
            guard: "hasEnoughAnswers",
            target: "generatingDraft",
            actions: assign({
              answers: ({ context, event }) => ({
                ...context.answers,
                [context.currentQuestion ?? "q"]: event.answer,
              }),
              questionCount: ({ context }) => context.questionCount + 1,
            }),
          },
          {
            target: "fetchingNextQuestion",
            actions: assign({
              answers: ({ context, event }) => ({
                ...context.answers,
                [context.currentQuestion ?? "q"]: event.answer,
              }),
              questionCount: ({ context }) => context.questionCount + 1,
            }),
          },
        ],
      },
    },

    fetchingNextQuestion: {
      invoke: {
        src: "askQuestion",
        input: ({ context }) => ({
          sessionId: context.sessionId!,
          answer: Object.values(context.answers).at(-1) ?? "",
          questionCount: context.questionCount,
        }),
        onDone: {
          target: "askingQuestion",
          actions: assign({ currentQuestion: ({ event }) => event.output.question }),
        },
        onError: {
          target: "error",
          actions: assign({ error: ({ event }) => String(event.error) }),
        },
      },
    },

    generatingDraft: {
      invoke: {
        src: "generateDraft",
        input: ({ context }) => ({
          sessionId: context.sessionId!,
          answers: context.answers,
        }),
        onDone: {
          target: "reviewingDraft",
          actions: assign({
            draftContent: ({ event }) => event.output.draftContent,
            previewContent: ({ event }) => event.output.draftContent,
          }),
        },
        onError: {
          target: "error",
          actions: assign({ error: ({ event }) => String(event.error) }),
        },
      },
    },

    reviewingDraft: {
      on: {
        EDIT_DRAFT: {
          actions: assign({ draftContent: ({ event }) => event.content }),
        },
        REQUEST_REGENERATE: { target: "generatingDraft" },
        APPROVE_DRAFT: { target: "confirmingPublish" },
      },
    },

    confirmingPublish: {
      on: {
        CONFIRM_PUBLISH: { target: "publishing" },
        EDIT_DRAFT: {
          target: "reviewingDraft",
          actions: assign({ draftContent: ({ event }) => event.content }),
        },
      },
    },

    publishing: {
      invoke: {
        src: "publishSkill",
        input: ({ context }) => ({
          content: context.draftContent!,
          sessionId: context.sessionId!,
        }),
        onDone: { target: "published" },
        onError: {
          target: "error",
          actions: assign({ error: ({ event }) => String(event.error) }),
        },
      },
    },

    published: {
      type: "final",
    },

    error: {
      on: {
        RETRY: { target: "generatingDraft" },
        RESET: {
          target: "selectDomain",
          actions: assign(INITIAL_CONTEXT),
        },
      },
    },
  },
});
