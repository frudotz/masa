"""ADR-0003 v2 model: unanimous durable votes, freeze, membership only shrinks.
At most ONE seat deviates (host or guest). usage: unanimous_model.py <variant> <runs> <seed>
Variants: full, or a deliberately broken rule: majority, no-freeze, trust-claims, lost-vote, no-gate, continue-on-clash, forget-base
A log is a tuple of entry ids. Votes are signatures: they cannot be forged, a deviating seat may sign anything."""
import random, sys

def run(rng, variant, steps=120):
    n = rng.randint(3, 5)
    bad = rng.choice([None] + list(range(n)))          # deviating seat
    M = frozenset(range(n)); host = 0; e = 1; uid = 0
    votes = {}                                          # (epoch, log) -> seats that signed
    voted = {s: {} for s in range(n)}                   # durable: seat -> {(epoch, revision): log}
    frozen = {s: 0 for s in range(n)}                   # seat refuses votes for epochs <= this
    base = {1: ()}; members = {1: M}; hosts = {1: 0}; props = {1: []}; final = []; shrinks = 0; ended = False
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
        if certified(ep, log):                          # an old certificate may complete late, but only inside later bases
            for later in range(ep + 1, e + 1): assert base[later][:len(log)] == log, 'late commit outside a later base'
    for _ in range(steps):
        a = rng.random()
        if a < .35 and not ended:                                     # propose (a deviating host may propose conflicting logs)
            ep = rng.choice(sorted(members)); h = hosts[ep]
            tips = [l for l in props[ep] if certified(ep, l)] + [base[ep]]
            if variant == 'no-gate' and props[ep]: tips = props[ep]
            t = max(tips, key=len) if honest(h) else rng.choice(tips)
            if honest(h) and (ep, len(t) + 1) in voted[h] or honest(h) and frozen[h] >= ep: continue
            uid += 1; l = t + (uid,); props[ep].append(l); vote(ep, l, h)
        elif .35 <= a < .85:                                   # delayed or reordered delivery to one guest
            ep = rng.choice(sorted(members))
            if not props[ep]: continue
            l = rng.choice(props[ep]); s = rng.choice(sorted(members[ep]))
            if honest(s):
                if frozen[s] >= ep and variant != 'no-freeze': continue
                if (ep, len(l)) in voted[s] or not (variant == 'no-gate' or certified(ep, l[:-1])): continue
            vote(ep, l, s)
        elif .85 <= a < .87 and variant == 'lost-vote':        # storage loss after signing, seat keeps voting
            s = rng.randrange(n)
            if voted[s]: voted[s].pop(max(voted[s]))
        elif a > .96 and not ended and len(members[e]) >= 3:          # DO grants one shrink; every remaining seat consents
            R = set(members[e]); R.discard(rng.choice(sorted(R)))
            for s in R: frozen[s] = max(frozen[s], e)   # consent = freeze, durable
            tips = {s: max([l for (ep, _), l in voted[s].items() if ep == e] + [base[e]], key=len) for s in R}
            if variant == 'forget-base': tips = {s: () if t == base[e] else t for s, t in tips.items()}
            chosen = set()
            for me in [s for s in R if honest(s)]:      # each honest seat decides from what IT was sent
                got = dict(tips)
                if bad in R:                            # may hide votes or tell seats different things; cannot forge the host
                    got[bad] = rng.choice([base[e]] + [l for l in props[e] if certified(e, l[:-1])])
                    if variant == 'forget-base': got[bad] = ()
                top = max(got.values(), key=len)
                if variant == 'trust-claims':           # broken: keep the last move only if everybody admits it
                    if any(len(t) < len(top) for t in got.values()) and top != base[e]: top = top[:-1]
                elif any(t != top[:len(t)] for t in got.values()):   # two signed proposals in one epoch: host cheated
                    top = min(got.values(), key=len) if variant == 'continue-on-clash' else None
                chosen.add(top)
            # No full base signature set: match ends. Removed seats may still receive old messages, so the loop goes on.
            if len(chosen) != 1 or None in chosen or rng.random() < .1: ended = True; continue
            top = chosen.pop()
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
