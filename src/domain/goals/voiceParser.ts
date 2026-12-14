/**
 * ADV-11 Multilingual Voice Entry Parser (EN / BN / HI).
 * Normalizes Bengali (০-৯) & Devanagari (०-९) numerals into integer rupees/paise
 * for review before customer confirmation. Never writes money silently.
 */
const DIGIT_MAP: Record<string, string> = {
  "০": "0", "১": "1", "২": "2", "৩": "3", "৪": "4",
  "৫": "5", "৬": "6", "৭": "7", "৮": "8", "৯": "9",
  "०": "0", "१": "1", "२": "2", "३": "3", "४": "4",
  "५": "5", "६": "6", "७": "7", "८": "8", "९": "9",
};

export function normalizeIndicNumerals(text: string): string {
  return text.replace(/[০-৯०-९]/g, (ch) => DIGIT_MAP[ch] ?? ch);
}

export interface ParsedVoiceSave {
  amountRupees: string | null;
  note: string;
  detectedLanguageHint: "en" | "bn" | "hi";
}

export function parseVoiceSaveUtterance(transcript: string): ParsedVoiceSave {
  const clean = normalizeIndicNumerals(transcript.trim());
  const match = clean.match(/(?:₹|rs\.?|rupees?|টাকা|रुपये|रुपए)?\s*(\d+(?:\.\d{1,2})?)/i);

  let detectedLanguageHint: "en" | "bn" | "hi" = "en";
  if (/[\u0980-\u09FF]/.test(transcript)) detectedLanguageHint = "bn";
  else if (/[\u0900-\u097F]/.test(transcript)) detectedLanguageHint = "hi";

  return {
    amountRupees: match?.[1] ?? null,
    note: transcript.trim(),
    detectedLanguageHint,
  };
}
