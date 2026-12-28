"""ADR-0003 v2 model: unanimous durable votes, freeze, membership only shrinks.
At most ONE seat deviates (host or guest). usage: unanimous_model.py <variant> <runs> <seed>
Variants: full, or a deliberately broken rule: majority, no-freeze, trust-claims, lost-vote, no-gate, continue-on-clash
A log is a tuple of entry ids. Votes are signatures: they cannot be forged, a deviating seat may sign anything."""
import random, sys

def run(rng, variant, steps=120):
    n = rng.randint(3, 5)
    bad = rng.choice([None] + list(range(n)))          # deviating seat
    M = frozenset(range(n)); host = 0; e = 1; uid = 0
    votes = {}                                          # (epoch, log) -> seats that signed
    voted = {s: {} for s in range(n)}                   # durable: seat -> {(epoch, revision): log}
    frozen = {s: 0 for s in range(n)}                   # seat refuses votes for epochs <= this
    base = {1: ()}; members = {1: M}; hosts = {1: 0}; props = {1: []}; final = []; shrinks = 0
    honest = lambda s: s != bad
    def certified(ep, log):
        if log == base[ep]: return True
        m = members[ep]; v = votes.get((ep, log), set()) | ({bad} if bad in m else set())
        need = len(m) // 2 + 1 if variant == 'majority' else len(m)
        return len(v & m) >= need
    def vote(ep, log, s):
        votes.setdefault((ep, log), set()).add(s); voted[s][(ep, len(log))] = log
        # every certificate an honest seat could ever see must agree with all earlier ones
        if certified(ep, log) and log not in final:
            for f in final:
                k = min(len(f), len(log)); assert f[:k] == log[:k], 'two committed histories'
            final.append(log)
    for _ in range(steps):
        a = rng.random()
        if a < .35:                                     # propose (a deviating host may propose conflicting logs)
            ep = rng.choice(sorted(members)); h = hosts[ep]
            tips = [l for l in props[ep] if certified(ep, l)] + [base[ep]]
            if variant == 'no-gate' and props[ep]: tips = props[ep]
            t = max(tips, key=len) if honest(h) else rng.choice(tips)
            if honest(h) and (ep, len(t) + 1) in voted[h] or honest(h) and frozen[h] >= ep: continue
            uid += 1; l = t + (uid,); props[ep].append(l); vote(ep, l, h)
        elif a < .85:                                   # delayed or reordered delivery to one guest
            ep = rng.choice(sorted(members))
            if not props[ep]: continue
            l = rng.choice(props[ep]); s = rng.choice(sorted(members[ep]))
            if honest(s):
                if frozen[s] >= ep and variant != 'no-freeze': continue
                if (ep, len(l)) in voted[s] or not (variant == 'no-gate' or certified(ep, l[:-1])): continue
            vote(ep, l, s)
        elif a < .87 and variant == 'lost-vote':        # storage loss after signing, seat keeps voting
            s = rng.randrange(n)
            if voted[s]: voted[s].pop(max(voted[s]))
        elif a > .96 and len(members[e]) >= 3:          # DO grants one shrink; every remaining seat consents
            R = set(members[e]); R.discard(rng.choice(sorted(R)))
            for s in R: frozen[s] = max(frozen[s], e)   # consent = freeze, durable
            tips = {s: max([l for (ep, _), l in voted[s].items() if ep == e] + [base[e]], key=len) for s in R}
            if bad in R:                                # may hide its votes, never forge the host's signature
                tips[bad] = rng.choice([base[e]] + [l for l in props[e] if certified(e, l[:-1])])
            top = max(tips.values(), key=len)
            if variant == 'trust-claims':               # broken: keep the last move only if everybody admits it
                if any(len(t) < len(top) for t in tips.values()) and top != base[e]: top = top[:-1]
            clash = any(t != top[:len(t)] for t in tips.values())
            if clash and variant != 'trust-claims':     # two signed proposals for one revision prove a cheating host
                if variant != 'continue-on-clash': break  # rule: the match ends, nothing is rolled back
                top = min(tips.values(), key=len)
            e += 1; shrinks += 1; members[e] = frozenset(R); base[e] = top; props[e] = []
            hosts[e] = hosts[e - 1] if hosts[e - 1] in R else min(R)
            if top not in final and top:                # OPEN is signed by all remaining seats, so the base is final
                for f in final:
                    k = min(len(f), len(top)); assert f[:k] == top[:k], 'two committed histories'
                final.append(top)
            for f in final: assert len(f) <= len(top) and top[:len(f)] == f, 'committed move lost by the change'
    return len(max(final, key=len, default=())), shrinks

if __name__ == '__main__':
    v, runs, seed = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]); err = {}; mv = sh = 0
    for i in range(runs):
        try: a, b = run(random.Random(seed * 10**7 + i), v); mv += a; sh += b
        except AssertionError as x: err[str(x)] = err.get(str(x), 0) + 1
    print(f'{v} seed={seed} runs={runs} violations={err} avg_committed={mv/runs:.1f} avg_changes={sh/runs:.1f}')
