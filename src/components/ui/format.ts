/** "8-12", or "8" when both ends are the same */
export const repRange = (min: number, max: number) => (min === max ? `${min}` : `${min}-${max}`);

/** The coach writes with markdown stars and emoji; the app shows plain text */
export const plainText = (text: string | undefined) =>
  (text || '')
    .replace(/\*/g, '')
    .replace(/[\p{Extended_Pictographic}\uFE0F]/gu, '')
    .replace(/ {2,}/g, ' ')
    .trim();
