/**
 * workers-types gives `generateKey` one wide return type. @masa/protocol is written against the
 * DOM types, where a key pair algorithm returns a pair. Types only.
 */
interface SubtleCrypto {
  generateKey(
    algorithm: { name: string; namedCurve: string },
    extractable: boolean,
    keyUsages: string[],
  ): Promise<CryptoKeyPair>;
}
