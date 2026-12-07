import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  normalizeText,
  matchesSecretPhrase,
  classifySpeech
} from "../src/speechClassifier.js";

describe("VoiceShield Automated Tests", () => {

  it("should normalize text", () => {
    assert.equal(normalizeText(" HELP! ME "), "help me");
  });

  it("should detect the secret phrase", () => {
    assert.equal(
      matchesSecretPhrase("red umbrella", "red umbrella"),
      true
    );
  });

  it("should reject an incorrect secret phrase", () => {
    assert.equal(
      matchesSecretPhrase("hello there", "red umbrella"),
      false
    );
  });

  it("should detect English distress speech", () => {
    const result = classifySpeech(
      "Help me, I am in danger",
      "red umbrella"
    );

    assert.equal(result.level, "warning");
  });

  it("should detect Hindi distress speech", () => {
    const result = classifySpeech("मदद बचाओ", "red umbrella");

    assert.equal(result.level, "warning");
  });

  it("should detect Telugu distress speech", () => {
    const result = classifySpeech("సహాయం", "red umbrella");

    assert.equal(result.level, "warning");
  });

  it("should detect the secret phrase in speech", () => {
    const result = classifySpeech("red umbrella", "red umbrella");

    assert.equal(result.secretMatched, true);
  });

  it("should identify normal conversation", () => {
    const result = classifySpeech(
      "Today is a beautiful day",
      "red umbrella"
    );

    assert.equal(result.level, "normal");
  });

  it("should detect route risk", () => {
    const result = classifySpeech(
      "The driver is taking a wrong route",
      "red umbrella"
    );

    assert.ok(result.cues.includes("Route / transit risk"));
  });

});