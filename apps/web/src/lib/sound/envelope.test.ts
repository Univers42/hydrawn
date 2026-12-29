import { describe, expect, it } from "vitest";
import {
  ENV_STEP_MS,
  LEVEL_TARGET,
  MAX_GAIN,
  MIN_GAIN,
  bars,
  decodeEnv,
  encodeEnv,
  envelopeOf,
  gainFor,
  trimmedToSpeech,
} from "./envelope.ts";

const RATE = 48_000;

/** `ms` of a sine at `level` (its peak), after `silence` ms of nothing. */
function tone(ms: number, level: number, silence = 0): Float32Array {
  const lead = Math.round((silence / 1000) * RATE);
  const samples = new Float32Array(lead + Math.round((ms / 1000) * RATE));
  for (let i = lead; i < samples.length; i++) {
    samples[i] = level * Math.sin((2 * Math.PI * 440 * i) / RATE);
  }
  return samples;
}

describe("envelopeOf: how loud a take is, a value every 20 ms", () => {
  it("has one value for each 20 ms, the last one for what is left", () => {
    expect(ENV_STEP_MS).toBe(20);
    expect(envelopeOf(tone(1000, 0.5), RATE)).toHaveLength(50);
    expect(envelopeOf(tone(1010, 0.5), RATE)).toHaveLength(51);
    expect(envelopeOf(new Float32Array(0), RATE)).toHaveLength(0);
  });

  it("is 0 for silence and rises with the level, never past 255", () => {
    const env = envelopeOf(tone(200, 0.5, 200), RATE);
    expect([...env.slice(0, 10)]).toEqual(Array.from({ length: 10 }, () => 0));
    // A sine at half scale has an RMS of 0.354: 90 of 255.
    for (const value of env.slice(10)) expect(value).toBeGreaterThanOrEqual(88);
    for (const value of env.slice(10)) expect(value).toBeLessThanOrEqual(92);
    expect(Math.max(...envelopeOf(tone(100, 4), RATE))).toBe(255);
  });

  it("goes to text and back unchanged", () => {
    const env = envelopeOf(tone(333, 0.8, 50), RATE);
    const text = encodeEnv(env);
    expect(text).toMatch(/^[A-Za-z0-9+/]*={0,2}$/);
    expect([...decodeEnv(text)]).toEqual([...env]);
    expect([...decodeEnv("not base64 !")]).toEqual([]);
    expect(encodeEnv(new Uint8Array(0))).toBe("");
  });
});

describe("gainFor: what brings a take's loudest moment to the same level as every other", () => {
  it("turns a quiet take up and a loud one down, to the target", () => {
    const quiet = gainFor(tone(500, 0.2));
    expect(quiet).toBe(445);
    expect(gainFor(tone(500, LEVEL_TARGET))).toBe(100);
    expect(gainFor(tone(500, 1))).toBe(Math.round(LEVEL_TARGET * 100));
  });

  it("is never more than its bounds, and leaves silence as it is", () => {
    expect(gainFor(tone(500, 0.001))).toBe(MAX_GAIN);
    expect(gainFor(tone(500, 40))).toBe(MIN_GAIN);
    expect(gainFor(new Float32Array(4800))).toBe(100);
    expect(gainFor(new Float32Array(0))).toBe(100);
  });
});

describe("bars: a waveform as wide as the row", () => {
  it("takes the loudest value under each bar, as a share of the take's loudest", () => {
    const env = Uint8Array.from([0, 10, 20, 40, 0, 0, 80, 20]);
    expect(bars(env, 4)).toEqual([0.125, 0.5, 0, 1]);
    expect(bars(env, 16)).toHaveLength(8);
    expect(bars(new Uint8Array(0), 4)).toEqual([]);
    expect(bars(Uint8Array.from([0, 0, 0]), 3)).toEqual([0, 0, 0]);
  });
});

describe("trimmedToSpeech: the two ends a take is trimmed to when it is kept", () => {
  it("cuts the silence before the first word and after the last, leaving a breath", () => {
    const env = envelopeOf(tone(1000, 0.5, 600), RATE);
    const padded = new Uint8Array(env.length + 40);
    padded.set(env);
    const trim = trimmedToSpeech(padded, padded.length * ENV_STEP_MS);
    // Speech from 600 ms to 1600 ms; 100 ms is kept on each side.
    expect(trim.from).toBe(500);
    expect(trim.to).toBe(1700);
  });

  it("leaves a take that starts and ends in speech, and a silent one, whole", () => {
    const env = envelopeOf(tone(500, 0.5), RATE);
    expect(trimmedToSpeech(env, 500)).toEqual({ from: null, to: null });
    expect(trimmedToSpeech(new Uint8Array(50), 1000)).toEqual({ from: null, to: null });
  });
});
