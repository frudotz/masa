/** Whether others would see anything of this name. The room refuses one that is empty or invisible. */
export const hasName = (text: string): boolean => /[^\p{C}\p{Z}]/u.test(text);
