import { expect, test } from "bun:test";
import { voiceEnabled } from "./useVoiceCoach";

test("la voz se prende según el modo y los auriculares", () => {
  expect(voiceEnabled("apagada", true)).toBe(false);
  expect(voiceEnabled("siempre", false)).toBe(true);
  expect(voiceEnabled("auriculares", true)).toBe(true);
  expect(voiceEnabled("auriculares", false)).toBe(false);
});
