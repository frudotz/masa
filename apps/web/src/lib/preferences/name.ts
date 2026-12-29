/** Whether others would see anything of this name. The room refuses one that is empty or invisible. */
export const hasName = (text: string): boolean =>
  /[\p{L}\p{N}\p{P}\p{S}]/u.test(
    // Letters and signs by their class, but blank on the screen.
    text.replace(/[\u115f\u1160\u2800\u3164\uffa0]/g, ''),
  );
