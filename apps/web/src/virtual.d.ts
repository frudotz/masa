declare module 'virtual:masa-rules/*' {
  const texts: Readonly<Record<string, import('../rules-text').RulesText>>;
  export default texts;
}
