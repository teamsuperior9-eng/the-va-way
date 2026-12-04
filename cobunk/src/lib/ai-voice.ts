// How the AI sounds: the company picks a personality and how many emojis, and can add its own
// notes. Used for every AI draft, every message an automation sends with AI on, and the AI's
// answers to replies. The fair housing check and the facts-only rule apply whatever the voice.

import type { AutomationSettings, EmojiLevel, Personality } from "./workflow-types";

export const PERSONALITIES: Record<Personality, { label: string; hint: string; example: string; prompt: string }> = {
  professional: {
    label: "Professional", hint: "Polished and courteous, like a good property manager.",
    example: "Hi Dana, your move-in is confirmed for Monday, May 4. Please reply with any questions.",
    prompt: "Polished and professional: clear, courteous, complete sentences, no slang.",
  },
  warm: {
    label: "Warm and friendly", hint: "Kind and plain-spoken, like a helpful neighbor.",
    example: "Hi Dana! You're all set to move in Monday, May 4. We can't wait to have you.",
    prompt: "Warm and friendly, like a helpful neighbor: kind, plain words, a little upbeat.",
  },
  casual: {
    label: "Casual, like a friend", hint: "Relaxed and short, like texting a friend.",
    example: "hey Dana! you're all set for Monday the 4th. see you then",
    prompt: "Very casual, like texting a friend: short, relaxed, contractions, lowercase is fine in texts, no corporate phrases. Still respectful and clear.",
  },
  brief: {
    label: "Short and direct", hint: "One or two sentences. Just the facts.",
    example: "Dana, move-in confirmed: Monday, May 4.",
    prompt: "Short and direct: one or two sentences, just the facts, no filler.",
  },
};

export const EMOJIS: Record<EmojiLevel, { label: string; prompt: string }> = {
  none: { label: "No emojis", prompt: "Use no emojis." },
  some: { label: "A few", prompt: "Use at most one emoji, and only where it fits naturally (a welcome, a thank-you). Never in serious messages about money owed, problems or notices." },
  lots: { label: "Lots", prompt: "Use emojis freely where they fit, two or three at most per message. Never in serious messages about money owed, problems or notices." },
};

export const DEFAULT_PERSONALITY: Personality = "warm";
export const DEFAULT_EMOJI: EmojiLevel = "none";
export const VOICE_NOTES_MAX = 300;

/** The voice, as an instruction for the AI. */
export function voiceOf(set: Pick<AutomationSettings, "personality" | "emoji" | "voiceNotes" | "tone" | "signOff">): string {
  const p = PERSONALITIES[set.personality ?? DEFAULT_PERSONALITY] ?? PERSONALITIES[DEFAULT_PERSONALITY];
  const e = EMOJIS[set.emoji ?? DEFAULT_EMOJI] ?? EMOJIS[DEFAULT_EMOJI];
  const notes = (set.voiceNotes ?? "").replace(/\s+/g, " ").trim().slice(0, VOICE_NOTES_MAX);
  return [
    `Voice: ${p.prompt}`,
    e.prompt,
    set.tone && !/^warm and professional$/i.test(set.tone) ? `The company also describes its tone as: ${set.tone.slice(0, 80)}.` : "",
    notes ? `The company's own notes on its voice (follow them unless they break a rule above): ${notes}` : "",
    set.signOff ? `Sign texts and emails as: ${set.signOff.slice(0, 80)}` : "",
  ].filter(Boolean).join("\n");
}
