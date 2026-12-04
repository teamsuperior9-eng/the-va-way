/** How many blanks (__________) are still in the text. */
export const blanksIn = (text: string) => (text.match(/_{4,}/g) ?? []).length;
