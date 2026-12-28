export type Suffix = 'de' | 'in' | 'i' | 'e';

const digits = [
  'sıfır',
  'bir',
  'iki',
  'üç',
  'dört',
  'beş',
  'altı',
  'yedi',
  'sekiz',
  'dokuz',
] as const;

/** Turkish case endings for names, by the last thing one says: Çağrı'da, Umut'un, Işıl'ı, Ece'ye. */
export function withSuffix(name: string, suffix: Suffix): string {
  const spoken = name
    .toLocaleLowerCase('tr')
    .replace(/\d/g, (digit) => digits[Number(digit)]!)
    .replace(/[^\p{L}]/gu, '');
  const vowel = [...spoken].filter((c) => 'aeıioöuüâîû'.includes(c)).at(-1);
  const last = spoken.at(-1) ?? 'e';
  const open = 'aeıioöuüâîû'.includes(last);
  const back = 'aıouâû'.includes(vowel ?? 'e');
  const wide = back ? 'a' : 'e';
  const close = 'oöuüû'.includes(vowel ?? 'e')
    ? back
      ? 'u'
      : 'ü'
    : back
      ? 'ı'
      : 'i';
  switch (suffix) {
    case 'de':
      return `${name}'${'fstkçşhp'.includes(last) ? 't' : 'd'}${wide}`;
    case 'in':
      return `${name}'${open ? 'n' : ''}${close}n`;
    case 'i':
      return `${name}'${open ? 'y' : ''}${close}`;
    case 'e':
      return `${name}'${open ? 'y' : ''}${wide}`;
  }
}
