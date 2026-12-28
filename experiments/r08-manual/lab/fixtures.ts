const docsV4 = "192.0.2.10";
const docsV6 = "2001:db8::7";

export const sets = {
  empty: [],
  "one IPv4 host": [`1 1 UDP 2122260223 ${docsV4} 41000 typ host`],
  "one mDNS host": [
    "2 1 UDP 2122260223 11111111-2222-4333-8444-555555555555.local 41001 typ host",
  ],
  "dual-stack direct": [
    `1 1 UDP 2122260223 ${docsV4} 41000 typ host`,
    `2 1 UDP 2122260222 ${docsV6} 41001 typ host`,
  ],
  "dual-stack, mDNS and STUN": [
    "1 1 UDP 2122260223 11111111-2222-4333-8444-555555555555.local 41000 typ host",
    `2 1 UDP 2122260222 ${docsV6} 41001 typ host`,
    `3 1 UDP 1686052607 192.0.2.20 42000 typ srflx raddr ${docsV4} rport 41000`,
    `4 1 UDP 1686052606 2001:db8::9 42001 typ srflx raddr ${docsV6} rport 41001`,
  ],
  "two interfaces, dual-stack and STUN": [
    "1 1 UDP 2122260223 11111111-2222-4333-8444-555555555555.local 41000 typ host",
    "2 1 UDP 2122260222 22222222-3333-4444-8555-666666666666.local 41001 typ host",
    `3 1 UDP 2122260221 ${docsV6} 41002 typ host`,
    "4 1 UDP 2122260220 2001:db8::8 41003 typ host",
    `5 1 UDP 1686052607 192.0.2.20 42000 typ srflx raddr ${docsV4} rport 41000`,
    "6 1 UDP 1686052606 192.0.2.21 42001 typ srflx raddr 192.0.2.11 rport 41001",
    `7 1 UDP 1686052605 2001:db8::9 42002 typ srflx raddr ${docsV6} rport 41002`,
    "8 1 TCP 1518280447 192.0.2.11 9 typ host tcptype active",
  ],
} as const;

export const exchange = "0".repeat(32);
export function fixture(
  candidates: readonly string[],
  setup: "actpass" | "active" | "passive" = "actpass",
  max = 262144,
) {
  return {
    type: setup === "actpass" ? "offer" : "answer",
    sdp: [
      "v=0",
      `o=- 99 1 IN IP4 ${docsV4}`,
      "s=-",
      "t=0 0",
      "a=group:BUNDLE 0",
      "m=application 9 UDP/DTLS/SCTP webrtc-datachannel",
      `c=IN IP4 ${docsV4}`,
      "a=mid:0",
      "a=ice-ufrag:Fake",
      "a=ice-pwd:FakeSecretNeverUseForICE",
      "a=setup:" + setup,
      "a=fingerprint:sha-256 " + Array<string>(32).fill("00").join(":"),
      "a=sctp-port:5000",
      "a=max-message-size:" + max,
      ...candidates.map((candidate) => "a=candidate:" + candidate),
      "a=end-of-candidates",
      "",
    ].join("\r\n"),
  } satisfies RTCSessionDescriptionInit;
}
