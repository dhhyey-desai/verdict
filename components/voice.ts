"use client";

// Speaking and listening in the browser. Speech comes from /api/tts
// (ElevenLabs) when a key is set, and from the browser's own voice when it
// is not, so every voice feature works with no setup at all.

let playing: HTMLAudioElement | null = null;

export function stopSpeaking() {
  playing?.pause();
  playing = null;
  if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
}

function browserSpeak(text: string, lang: string): Promise<void> {
  return new Promise((resolve) => {
    if (!("speechSynthesis" in window)) return resolve();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    u.rate = 1.02;
    const voices = window.speechSynthesis.getVoices();
    const voice = voices.find((v) => v.lang === lang) ?? voices.find((v) => v.lang.slice(0, 2) === lang.slice(0, 2));
    if (voice) u.voice = voice;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    u.onend = finish;
    u.onerror = finish;
    window.speechSynthesis.speak(u);
    // some browsers never fire onend; do not leave the caller waiting forever
    setTimeout(finish, Math.min(40000, 3000 + text.length * 95));
  });
}

export async function speak(text: string, lang = "en-GB"): Promise<void> {
  stopSpeaking();
  try {
    const res = await fetch("/api/tts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }) });
    if (res.status === 200) {
      const url = URL.createObjectURL(await res.blob());
      await new Promise<void>((resolve) => {
        const audio = new Audio(url);
        playing = audio;
        const finish = () => {
          URL.revokeObjectURL(url);
          resolve();
        };
        audio.onended = finish;
        audio.onerror = finish;
        audio.play().catch(finish);
      });
      return;
    }
  } catch {
    // fall through to the browser voice
  }
  await browserSpeak(text, lang);
}

type Recogniser = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: { results: { 0: { transcript: string } }[] }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
};

function recogniserCtor(): (new () => Recogniser) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recogniser; webkitSpeechRecognition?: new () => Recogniser };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export const canListen = () => recogniserCtor() !== null;

/** One utterance from the microphone. Resolves to "" if nothing was heard. */
export function listen(lang = "en-GB", maxMs = 8000): Promise<string> {
  return new Promise((resolve) => {
    const Ctor = recogniserCtor();
    if (!Ctor) return resolve("");
    const rec = new Ctor();
    rec.lang = lang;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    let done = false;
    const finish = (text: string) => {
      if (done) return;
      done = true;
      resolve(text);
    };
    rec.onresult = (e) => finish(e.results[0][0].transcript);
    rec.onerror = () => finish("");
    rec.onend = () => finish("");
    try {
      rec.start();
    } catch {
      finish("");
    }
    setTimeout(() => {
      try {
        rec.stop();
      } catch {
        // already stopped
      }
    }, maxMs);
  });
}
