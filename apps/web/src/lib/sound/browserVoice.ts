import { soundBytes, type Decoded } from "./clip.ts";
import type { Playing, VoiceClip } from "./voicePlayer.ts";
import {
  VOICE_CONSTRAINTS,
  pickVoiceType,
  type VoiceRecorderConstructor,
  type VoiceType,
} from "./voiceRecorder.ts";

/**
 * The browser's side of a scene's voice: the microphone, the decoder and the
 * loudspeaker. The one place those globals are named, so everything else under
 * `lib/sound/` is injected and tested without a browser.
 *
 * **One `AudioContext`, made when it is first needed** — which is always inside something
 * she did (Record, Play, the slider), because a browser gives no sound to a page that
 * has not been touched. Everything heard goes through one gain (`output`), which is also
 * where a browser spec listens (`window.__voiceOut`, development builds only).
 */

declare global {
  interface Window {
    /** Development builds: the context every voice is played in and the node they all pass. */
    __voiceOut?: { context: AudioContext; output: AudioNode };
    webkitAudioContext?: typeof AudioContext;
  }
}

export interface BrowserVoice {
  /** The format this browser records a voice in, or `null` when it cannot record one. */
  type(): VoiceType | null;
  /** The recorder class, for `VoiceRecorder`. */
  Recorder: VoiceRecorderConstructor;
  microphone(): Promise<MediaStream>;
  /** How loud a stream is, 0 to 1, read when asked. */
  meter(stream: MediaStream): { level: () => number; close: () => void };
  /** Decodes a file's bytes to samples (`clip.ts` › `measureClip`). */
  decodeFile(bytes: ArrayBuffer): Promise<Decoded>;
  /** Decodes a scene's sound, a `data:` URL, to what `start` plays. */
  decode(sound: string): Promise<AudioBuffer>;
  /** Plays `clip` from `offsetMs` into its played part, now (`voicePlayer.ts`). */
  start(clip: VoiceClip, offsetMs: number, forMs?: number): Playing;
  /**
   * Makes the loudspeaker ready, **now**: to be called inside the very press that will
   * lead to sound — Play, Listen, Record, the slider. A browser gives a page no sound
   * until it is touched, and some (Safari, Firefox) only let it be asked for in the
   * handler of that touch itself: asked a frame later, when the first sample is due, the
   * answer is silence.
   */
  wake(): void;
  /**
   * What is played from now on, as a stream to be recorded, `microphone` with it when
   * there is one. Heard as before too. Its own track ends when the recorder stops it.
   * It is never without samples: where nothing is played, it is silence (`tap` below).
   */
  tap(microphone: MediaStream | null): MediaStream;
  /** Asks the browser to keep this site's data: a take must not be the first thing it clears. */
  persist(): Promise<void>;
  close(): void;
}

export function browserVoice(host: Window): BrowserVoice {
  let context: AudioContext | null = null;
  let output: GainNode | null = null;

  function audio(): { context: AudioContext; output: GainNode } {
    let made = context !== null && output !== null ? { context, output } : null;
    if (made === null) {
      const Context = globalThis.AudioContext ?? host.webkitAudioContext;
      const fresh = new Context();
      const gain = fresh.createGain();
      gain.connect(fresh.destination);
      context = fresh;
      output = gain;
      made = { context: fresh, output: gain };
      if (import.meta.env.DEV) host.__voiceOut = made;
    }
    // Suspended until the page is touched, and again after a long silence on a phone.
    if (made.context.state === "suspended") void made.context.resume();
    return made;
  }

  return {
    type: () =>
      typeof MediaRecorder === "undefined" || !host.navigator.mediaDevices?.getUserMedia
        ? null
        : pickVoiceType((mime) => MediaRecorder.isTypeSupported(mime)),
    Recorder: class {
      constructor(stream: MediaStream, options: MediaRecorderOptions) {
        return new MediaRecorder(stream, options);
      }
    } as unknown as VoiceRecorderConstructor,
    microphone: () => host.navigator.mediaDevices.getUserMedia(VOICE_CONSTRAINTS),
    meter: (stream) => {
      const { context: ctx } = audio();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      return {
        level: () => {
          analyser.getFloatTimeDomainData(samples);
          let peak = 0;
          for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
          return Math.min(1, peak);
        },
        close: () => source.disconnect(),
      };
    },
    decodeFile: async (bytes) => {
      const buffer = await audio().context.decodeAudioData(bytes);
      return {
        sampleRate: buffer.sampleRate,
        channels: Array.from({ length: buffer.numberOfChannels }, (_, at) =>
          buffer.getChannelData(at),
        ),
      };
    },
    decode: (sound) => {
      const bytes = soundBytes(sound);
      if (bytes === null) return Promise.reject(new Error("not a sound"));
      return audio().context.decodeAudioData(bytes);
    },
    start: (clip, offsetMs, forMs) => {
      const { context: ctx, output: out } = audio();
      const source = ctx.createBufferSource();
      source.buffer = clip.buffer as AudioBuffer;
      const gain = ctx.createGain();
      gain.gain.value = clip.gain;
      source.connect(gain);
      gain.connect(out);
      const from = (clip.fromMs + offsetMs) / 1000;
      const left = Math.max(0, (clip.toMs - clip.fromMs - offsetMs) / 1000);
      source.start(0, from, forMs === undefined ? left : Math.min(left, forMs / 1000));
      return {
        stop: () => {
          try {
            source.stop();
          } catch {
            // Already ended by itself.
          }
          gain.disconnect();
        },
      };
    },
    wake: () => {
      audio();
    },
    tap: (microphone) => {
      const { context: ctx, output: out } = audio();
      const both = ctx.createMediaStreamDestination();
      out.connect(both);
      // Silence, all the while. With no source running the stream stops giving samples, and
      // a recorder writing an MP4 lays the next voice straight after the last: the gap
      // between two voices was lost, and every one after the first came too early.
      const silence = ctx.createConstantSource();
      silence.offset.value = 0;
      silence.connect(both);
      silence.start();
      const heard = microphone ? ctx.createMediaStreamSource(microphone) : null;
      heard?.connect(both);
      const [track] = both.stream.getAudioTracks();
      if (track) {
        // The recorder ends a take by stopping its tracks, and nothing says so: `stop` is
        // where the taps are taken off, and the microphone let go.
        const stop = track.stop.bind(track);
        track.stop = () => {
          stop();
          out.disconnect(both);
          silence.stop();
          silence.disconnect();
          heard?.disconnect();
          for (const mine of microphone?.getTracks() ?? []) mine.stop();
        };
      }
      return both.stream;
    },
    persist: async () => {
      try {
        await host.navigator.storage?.persist?.();
      } catch {
        // The browser said no, or has no such thing: the take is still on its scene.
      }
    },
    close: () => {
      void context?.close();
      context = null;
      output = null;
      if (import.meta.env.DEV) delete host.__voiceOut;
    },
  };
}
