import test from "node:test";
import assert from "node:assert/strict";
import { agentSpecs, createCrewModel, GEMINI_OPENAI_BASE, PLANNER, SCRIBE } from "../src/model.mjs";

test("no key, no model: the crew says so instead of guessing", () => {
  assert.equal(createCrewModel({}), null);
});

test("a second free provider is an environment change", () => {
  const model = createCrewModel({ CREW_API_KEY: "gsk_x", CREW_MODEL_BASE_URL: "https://api.groq.com/openai/v1", CREW_MODEL: "llama-3.3-70b-versatile" });
  assert.equal(model.id, "crew-model");
});

test("a key builds a provider on the OpenAI-compatible endpoint", () => {
  const model = createCrewModel({ GEMINI_API_KEY: "k" });
  assert.equal(model.id, "crew-model");
  assert.equal(GEMINI_OPENAI_BASE, "https://generativelanguage.googleapis.com/v1beta/openai");
});

test("the model and endpoint can be swapped by environment", () => {
  const model = createCrewModel({ GEMINI_API_KEY: "k", CREW_MODEL: "gemini-2.5-flash", CREW_MODEL_BASE_URL: "http://localhost:1234/v1" });
  assert.equal(model.id, "crew-model");
});

test("both agents are told what they may and may not do", () => {
  const specs = agentSpecs({ id: "crew-model" });
  assert.equal(specs.planner.model, "crew-model");
  assert.match(specs.planner.instructions, /change nothing but that issue/i);
  assert.match(specs.scribe.instructions, /ONE line/i);
  assert.match(SCRIBE.instructions, /honest/i);
  assert.deepEqual(PLANNER.tools ?? [], []);
});
