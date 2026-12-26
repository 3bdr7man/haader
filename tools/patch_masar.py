#!/usr/bin/env python3
"""يطبق src/masar/patches.py على نسخة مسار المنشورة، ويجهز docs/masar بلا حاجة إلى المصدر الأول.

  python3 tools/patch_masar.py <الصفحة المفكوكة> <مجلد عمل خارج المستودع> [--local]
الناتج: app.html الجديدة في مجلد العمل، وsrc/masar/delta.json (الفروق وحدها). التشفير للإنتاج يتم في متصفح المسؤول، فلا يخرج المفتاح منه، ثم يوضع الملف المشفر في docs/masar/c.
--local: يشفّر بمفتاح عشوائي للاختبار المحلي ويكتب keys.sql، ولا يلمس docs.
"""
import difflib, gzip, hashlib, json, pathlib, re, secrets, base64, subprocess, sys, tempfile

R = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(R / 'src/masar')); sys.dont_write_bytecode = True
import patches as X
src, W = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]); local = '--local' in sys.argv
assert R not in W.resolve().parents and W.resolve() != R, 'مجلد العمل خارج المستودع: فيه إجابات الاختبارات'
W.mkdir(parents=True, exist_ok=True)
s0 = s = src.read_bytes().decode('utf8')
for a, b, n in X.P:
    assert s.count(a) == n, (s.count(a), a[:110]); s = s.replace(a, b)


def small(m):   # أصغر خط 12 بكسل في واجهة الصفحة
    out = []
    for rule in re.split(r'(?<=\})', m.group(0)):
        sel = rule.split('{')[0]
        out.append(rule if X.KEEP.search(sel) else re.sub(r'(font(?:-size)?:[^;{}]*?)\b(?:9|1[01])(?:\.\d+)?px', r'\g<1>12px', rule))
    return ''.join(out)


i = s.index('id="masar-build"'); head = re.sub(r'<style[^>]*>[\s\S]*?</style>', small, s[:i]); s = head + s[i:]
j = s[:s.index('id="masar-build"')].rindex('</style>'); s = s[:j] + X.CSS + s[j:]
core = lambda t: re.sub(r'(<script type="application/json" id="masar-(?:embed|build)">)[\s\S]*?(</script>)', r'\1\2', t).strip()
m = re.search(r'(<script type="application/json" id="masar-build">)([\s\S]*?)(</script>)', s); B = json.loads(m.group(2))
eng, exe = B['changes'][-1]['eng'], B['changes'][-1]['exec']
for rel, chs in X.RELEASES:
    n = max(c['n'] for c in B['changes'])
    B['changes'] += [{'id': 'c%04d' % (n + 1 + k), 'k': 'c', 'n': n + 1 + k, 'eng': eng, 'exec': exe, 'g': rel['g'], 'v': rel['v'], 'st': 'review', 'prob': '', 'note': '', **c} for k, c in enumerate(chs)]
    B['releases'].append({'k': 'r', 'eng': eng, 'id': 'r' + rel['v'], **rel, 'fix': [], 'add': [], 'imp': []})
B.update(v=rel['v'], name=rel['name'], g=rel['g'], hash=hashlib.sha256(core(s).encode()).hexdigest())
s = s[:m.start(2)] + json.dumps(B, ensure_ascii=False).replace('</', '<\\/') + s[m.end(2):]
for x in re.findall(r'<script>([\s\S]*?)</script>', s):
    with tempfile.NamedTemporaryFile('w', suffix='.js', encoding='utf8') as f:
        f.write(x); f.flush(); r = subprocess.run(['node', '--check', f.name], capture_output=True, text=True); assert r.returncode == 0, r.stderr[:600]

shim = (R / 'src/masar/shim.js').read_text(encoding='utf8'); raw = s.encode('utf8'); build = hashlib.sha256(raw + shim.encode()).hexdigest()[:12]
(W / 'app.html').write_bytes(raw)
u16 = lambda t: len(t.encode('utf-16-le')) // 2   # مواضع بوحدات نصوص المتصفح
D = []


def diff(a, b, at, cut):   # أسطر ثم أجزاء، فلا يخرج في الفروق إلا ما تغير
    A, C = cut(a), cut(b); pos = [at]
    for x in A: pos.append(pos[-1] + u16(x))
    for tag, a1, a2, b1, b2 in difflib.SequenceMatcher(None, A, C, autojunk=False).get_opcodes():
        o, w = ''.join(A[a1:a2]), ''.join(C[b1:b2])
        if tag == 'equal': continue
        if cut is LINES and o and w: diff(o, w, pos[a1], PARTS)
        else: D.append([pos[a1], u16(o), w])


LINES, PARTS = (lambda t: t.splitlines(True)), (lambda t: re.findall(r'[^,;{}]*[,;{}]|[^,;{}]+$', t))
diff(s0, s, 0, LINES)
u = s0.encode('utf-16-le'); out, at = [], 0
for i_, n_, w in D: out += [u[at * 2:i_ * 2], w.encode('utf-16-le')]; at = i_ + n_
assert b''.join(out + [u[at * 2:]]).decode('utf-16-le') == s, 'الفروق لا تعيد بناء الصفحة'
(R / 'src/masar/delta.json' if not local else W / 'delta.json').write_text(json.dumps({'from': hashlib.sha256(s0.encode()).hexdigest(), 'to': hashlib.sha256(raw).hexdigest(), 'build': build, 'd': D}, ensure_ascii=False), encoding='utf8')

old = re.search(r'MASAR_BUILD\s*=\s*"([0-9a-f]{12})"', (R / 'docs/masar/index.html').read_text(encoding='utf8')).group(1)
page = (R / 'docs/masar/index.html').read_text(encoding='utf8')
k = page.index("const REST = CFG.url + '/rest/v1/'"); a = page.rindex('<script>', 0, k) + len('<script>'); b = page.index('</script>', k)
page = page[:a] + '\n' + shim + page[b:]; page = page.replace(old, build)
if local:
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    key = secrets.token_bytes(32); (W / 'c').mkdir(exist_ok=True); [f.unlink() for f in (W / 'c').glob('*')]
    iv = secrets.token_bytes(12); (W / 'c' / f'app-{build}.bin').write_bytes(iv + AESGCM(key).encrypt(iv, gzip.compress(raw, 9, mtime=0), None))
    (W / 'keys.sql').write_text(f"insert into masar_key (build, k) values ('{build}', '{base64.b64encode(key).decode()}');\n"); (W / 'index.html').write_text(page, encoding='utf8')
else:
    C_ = R / 'docs/masar/c'
    for f in C_.glob(f'f-*-{old}.bin'): f.rename(C_ / f.name.replace(old, build))   # ملفات الواجب كما هي: المفتاح نفسه يُنسخ للبناء الجديد
    (R / 'docs/masar/index.html').write_text(page, encoding='utf8'); print('ضع', f'app-{build}.bin', 'في docs/masar/c واحذف', f'app-{old}.bin')
print('build', old, '→', build, '| فروق', len(D), '| حجم', (R / 'src/masar/delta.json' if not local else W / 'delta.json').stat().st_size)
