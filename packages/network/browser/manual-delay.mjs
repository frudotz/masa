/* global console, performance, process, RTCPeerConnection, setTimeout */
// Standalone measurement. Only state, durations and counts leave the page.
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { lookup } from 'node:dns/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, firefox } from '@playwright/test';

const lab = process.argv.includes('--lab');
const quick = process.argv.includes('--quick');
const stun = process.argv.includes('--stun');
const loopback = (await lookup('localhost', { family: 4 })).address;
const server = createServer((_, response) => response.end('<!doctype html>'));
await new Promise((resolve) => server.listen(0, loopback, resolve));
try {
  for (const engine of [firefox, chromium]) {
    const home = await mkdtemp(join(tmpdir(), 'masa-delay-'));
    for (const folder of ['Application Support', 'Caches'])
      await mkdir(join(home, 'Library', folder, 'Firefox'), {
        recursive: true,
      });
    const env =
      process.platform === 'darwin' && engine === firefox
        ? { ...process.env, HOME: home, CFFIXED_USER_HOME: home }
        : process.env;
    const browser = await engine
      .launch({
        env,
        ...(lab && engine === chromium
          ? { args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] }
          : {}),
        ...(lab && engine === firefox
          ? {
              firefoxUserPrefs: {
                'media.peerconnection.ice.obfuscate_host_addresses': false,
                'media.peerconnection.ice.loopback': true,
              },
            }
          : {}),
      })
      .catch(() => null);
    if (!browser) {
      console.log(
        JSON.stringify({ engine: engine.name(), error: 'launch-failed' }),
      );
      await rm(home, { recursive: true, force: true }).catch(() => undefined);
      continue;
    }
    try {
      const page = await browser.newPage();
      await page.goto(`http://${loopback}:${server.address().port}`);
      const result = await page.evaluate(
        async ({ quick, stun }) => {
          const trials = quick
            ? ['immediate', 'immediate', 'immediate', 'held', 'held', 'held']
            : ['held', 'held', 'held', 'immediate'];
          const iceServers = stun
            ? [{ urls: 'stun:stun.cloudflare.com:3478' }]
            : [];
          const sleep = (ms) =>
            new Promise((resolve) => setTimeout(resolve, ms));
          const gather = async (peer, description) => {
            await peer.setLocalDescription(description);
            const end = performance.now() + 12_000;
            while (peer.iceGatheringState !== 'complete') {
              if (performance.now() >= end)
                throw new Error('gathering-timeout');
              await sleep(25);
            }
          };
          return Promise.all(
            trials.map(async (method) => {
              const host = new RTCPeerConnection({ iceServers });
              const guest = new RTCPeerConnection({ iceServers });
              const states = [];
              const began = performance.now();
              const channel = host.createDataChannel('test');
              let received = false;
              guest.ondatachannel = ({ channel }) => {
                channel.onmessage = ({ data }) => {
                  received = data === 'ping';
                };
              };
              guest.oniceconnectionstatechange = () => {
                states.push({
                  state: guest.iceConnectionState,
                  ms: Math.round(performance.now() - began),
                });
              };
              try {
                await gather(host, await host.createOffer());
                const { sdp } = host.localDescription;
                const lines = sdp.trimEnd().split(/\r?\n/);
                const candidates = lines.filter((line) =>
                  line.startsWith('a=candidate:'),
                );
                const bare = lines.filter(
                  (line) =>
                    !line.startsWith('a=candidate:') &&
                    line !== 'a=end-of-candidates',
                );
                await guest.setRemoteDescription({
                  type: 'offer',
                  sdp: method === 'held' ? bare.join('\r\n') + '\r\n' : sdp,
                });
                await gather(guest, await guest.createAnswer());
                const answerMade = performance.now();
                await sleep(quick ? 100 : 120_000);
                const answerDelayMs = Math.round(
                  performance.now() - answerMade,
                );
                const beforeAnswer = guest.iceConnectionState;
                await host.setRemoteDescription(guest.localDescription);
                if (method === 'held') {
                  for (const line of candidates)
                    await guest.addIceCandidate({
                      candidate: line.slice(2),
                      sdpMLineIndex: 0,
                    });
                }
                const end = performance.now() + 12_000;
                while (channel.readyState !== 'open' && performance.now() < end)
                  await sleep(25);
                if (channel.readyState === 'open') {
                  channel.send('ping');
                  while (!received && performance.now() < end) await sleep(25);
                }
                return {
                  method,
                  answerDelayMs,
                  beforeAnswer,
                  states,
                  received,
                  hostCandidates: candidates.length,
                  guestCandidates:
                    guest.localDescription.sdp.match(/^a=candidate:/gm)
                      ?.length ?? 0,
                };
              } catch {
                return { method, error: 'browser-operation-failed', states };
              } finally {
                host.close();
                guest.close();
              }
            }),
          );
        },
        { quick, stun },
      );
      console.log(
        JSON.stringify({
          engine: engine.name(),
          version: browser.version(),
          lab,
          quick,
          stun,
          result,
        }),
      );
    } finally {
      await browser.close();
      await rm(home, { recursive: true, force: true }).catch(() => undefined);
    }
  }
} finally {
  server.close();
}
