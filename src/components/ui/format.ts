/** "62.5 kg" */
export const kg = (weight: number): string => `${Math.round((Number(weight) || 0) * 100) / 100} kg`;

/** "30 s", "2 min", "2 min 30 s" */
export function restText(seconds: number): string {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  const parts = [total >= 60 && `${Math.floor(total / 60)} min`, (total % 60 > 0 || total === 0) && `${total % 60} s`];
  return parts.filter(Boolean).join(' ');
}

/** The rests to choose from, in seconds. A stored rest can be any other length. */
export const REST_CHOICES: readonly number[] = [30, 60, 90, 120, 150, 180, 300];

/** "8 to 12", or "8" when both ends are the same. Old routines can hold the ends the wrong way round. */
export const repRange = (min: number, max: number): string =>
  min === max ? `${min}` : `${Math.min(min, max)} to ${Math.max(min, max)}`;

/** The coach writes with markdown stars and emoji; the app shows plain text */
export const plainText = (text: string | undefined) =>
  (text || '')
    .replace(/\*/g, '')
    .replace(/[\p{Extended_Pictographic}\uFE0F]/gu, '')
    .replace(/ {2,}/g, ' ')
    .trim();
