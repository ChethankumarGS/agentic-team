// The crew's brain. Gemini through its OpenAI-compatible endpoint, so the same
// provider works locally and in CI, and a different model is one env var away.

import { chatCompletionsModel } from "@future-agi/omega-core";

export const GEMINI_OPENAI_BASE = "https://generativelanguage.googleapis.com/v1beta/openai";

// Any OpenAI-compatible provider will do: the key variable is CREW_API_KEY when
// it is set, so a second free provider is an environment change, not a code one.
export function createCrewModel(env = process.env) {
  const apiKey = env.CREW_API_KEY ?? env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return chatCompletionsModel({
    id: "crew-model",
    baseUrl: env.CREW_MODEL_BASE_URL ?? GEMINI_OPENAI_BASE,
    model: env.CREW_MODEL ?? "gemini-3.5-flash-lite",
    apiKey
  });
}

export const PLANNER = {
  id: "planner",
  name: "Planner",
  instructions: [
    "You are the Planner on a night crew that fixes code quality issues while a developer sleeps.",
    "You are given one SonarQube issue as JSON. Write a brief for a coding agent that will make the change.",
    "The brief must: name the file and line, say what is wrong in one sentence, say exactly what to change,",
    "and list the constraints: change nothing but that issue, keep behaviour identical, do not add dependencies,",
    "do not edit tests to make them pass, keep the change under about 40 lines.",
    "Finish with the command to verify: npm test.",
    "Write plain text, at most 120 words, no markdown headings, no preamble."
  ].join(" ")
};

export const SCRIBE = {
  id: "scribe",
  name: "Scribe",
  instructions: [
    "You are the Scribe on a night crew. You are given the facts of one finished job: the issue, what the fixer did,",
    "whether the tests passed, whether the SonarQube quality gate passed, and the commit.",
    "Write ONE line for the night log, past tense, at most 110 characters, that a tired developer can read at 7am.",
    "Be honest: if something failed, the line says it failed and why. No emoji, no exclamation marks, no praise.",
    "Output only that line."
  ].join(" ")
};

export function agentSpecs(model) {
  return {
    planner: { ...PLANNER, model: model.id, tools: [] },
    scribe: { ...SCRIBE, model: model.id, tools: [] }
  };
}
