# The picture checked against kept screenshots: the start line in each of the four cameras, taken headless
# (qa.mjs) and compared pixel by pixel with the ones kept before a change. The clouds are hidden (they drift
# on their own); any pixel that differs fails, and a picture of where is written.
#
#   python3 stunts/tools/golden.py save     keep this checkout's pictures (stunts/tools/golden/, not committed:
#                                           they are this machine's graphics chip's own)
#   python3 stunts/tools/golden.py          take them again and compare; exits 1 when they differ
#   python3 stunts/tools/golden.py ?nodepth (either way: the address's switches, to compare one against the rest)
#
# So: save on main before a change, run after it. Needs Pillow (pip install pillow), node and Chrome
# (CHROME=<path> for another one, as qa.mjs).
import json, os, shutil, socket, subprocess, sys, tempfile, time

try:
    from PIL import Image
except ImportError:
    sys.exit('golden.py needs Pillow: pip install pillow')

HERE = os.path.dirname(os.path.abspath(__file__))
GOLD = os.path.join(HERE, 'golden')
CAMS = ['incar', 'high', 'chase', 'tv']   # (the game's camera modes, 0..3)
SIZE = '1280x720'
ALLOW = 0   # pixels that may differ

# (a camera asked for until the game has it: a key press is now and then lost headless)
CAM = ("(async () => { const a = (StuntsCode.DSEG << 4) + StuntsCode.SYM.cameramode;"
       " for (let i = 0; i < 12 && mem[a] !== %d; i++) { await __tap('KeyC', 150); await __sleep(500); }"
       " await __sleep(1500); return mem[a]; })()")


def free_port():
    s = socket.socket(); s.bind(('127.0.0.1', 0)); p = s.getsockname()[1]; s.close(); return p


def take(out, query):
    port, cdp = free_port(), free_port()
    srv = subprocess.Popen([sys.executable, os.path.join(HERE, 'serve.py'), str(port)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        time.sleep(1)
        # (the clouds hidden: they drift on their own, no two runs alike)
        steps = [{'race': True}, {'eval': 'view.cloudMat.visible = false, stuntsFx.auto = false, 9'}, {'wait': 1500}]
        for i, name in enumerate(CAMS):
            steps += [{'eval': CAM % i}, {'shot': name}]
        f = os.path.join(out, 'steps.json')
        json.dump(steps, open(f, 'w'))
        r = subprocess.run(['node', os.path.join(HERE, 'qa.mjs'), f, out, '--url', 'http://127.0.0.1:%d/stunts/%s' % (port, query), '--port', str(cdp), '--size', SIZE],
                           capture_output=True, text=True, timeout=600)
        got = [l.split(':')[1].strip() for l in r.stdout.splitlines() if l.startswith('eval:')][1:]
        if 'racing: true' not in r.stdout or got != [str(i) for i in range(len(CAMS))]:
            sys.exit('the race did not start, or a camera was not reached:\n' + r.stdout[-2000:] + r.stderr[-2000:])
    finally:
        srv.terminate()


def compare(a, b, diff):
    A, B = Image.open(a).convert('RGB'), Image.open(b).convert('RGB')
    if A.size != B.size: return -1
    pa, pb, (W, H) = A.load(), B.load(), A.size
    bad = [(x, y) for y in range(H) for x in range(W) if pa[x, y] != pb[x, y]]
    if len(bad) > ALLOW:
        D = B.point(lambda v: v // 3)
        d = D.load()
        for x, y in bad: d[x, y] = (255, 0, 255)
        D.save(diff)
    return len(bad)


def main():
    args = sys.argv[1:]
    save = 'save' in args
    query = next((a for a in args if a.startswith('?')), '')
    out = tempfile.mkdtemp(prefix='golden-')
    take(out, query)
    if save:
        os.makedirs(GOLD, exist_ok=True)
        for n in CAMS: shutil.copy(os.path.join(out, n + '.png'), os.path.join(GOLD, n + '.png'))
        print('kept:', GOLD)
        return 0
    fail = 0
    for n in CAMS:
        g = os.path.join(GOLD, n + '.png')
        if not os.path.exists(g): sys.exit('nothing kept yet: python3 stunts/tools/golden.py save (on the checkout to compare against)')
        diff = os.path.join(out, n + '-diff.png')
        k = compare(g, os.path.join(out, n + '.png'), diff)
        if k < 0: print(n, 'another size than the kept one: save again'); fail = 1
        elif k > ALLOW: print(n, 'DIFFERS:', k, 'pixels, see', diff); fail = 1
        else: print(n, 'same')
    return fail


if __name__ == '__main__':
    sys.exit(main())
