#!/usr/bin/env python3
"""يجهّز حزمة استضافة ثابتة (dist/host) من docs/ لأي مضيف غير GitHub Pages. لا ينشر شيئاً ولا يعدّل docs/.

يبقى المسار /haader/ و/haader/masar/ كما هو، والمنصتان على نطاق واحد: مسار يقرأ جلسة حاضر من تخزين المتصفح،
فلو وُضعتا على نطاقين انفصل الدخول الموحد.

الاستخدام:
  python3 tools/build_host.py                                 الإنتاج: ملفات docs/ نفسها بلا تغيير
  python3 tools/build_host.py --backend <رابط> --key <مفتاح عام>   نسخة مرحلية على خادم اختبار، لا تتصل بقاعدة الإنتاج
"""
import argparse, hashlib, json, pathlib, shutil

R = pathlib.Path(__file__).resolve().parent.parent
a = argparse.ArgumentParser()
a.add_argument('--backend')
a.add_argument('--key', default='')
a.add_argument('--out', default=str(R / 'dist/host'))
o = a.parse_args()
cfg = json.loads((R / 'supabase/config.json').read_text(encoding='utf8'))
assert not o.key.startswith('sb_secret_'), 'المفتاح العام فقط'
assert bool(o.backend) == bool(o.key), '--backend و--key معاً'

OUT = pathlib.Path(o.out)
if OUT.exists(): shutil.rmtree(OUT)
shutil.copytree(R / 'docs', OUT / 'haader', ignore=shutil.ignore_patterns('.nojekyll', '*.md'))
for f in ('_headers', '_redirects', '404.html'): shutil.copy(R / 'hosting' / f, OUT / f)

if o.backend:
    for p in ('haader/index.html', 'haader/masar/index.html'):
        s = (OUT / p).read_text(encoding='utf8')
        assert cfg['url'] in s and cfg['publishable_key'] in s, p
        s = s.replace(cfg['url'], o.backend.rstrip('/')).replace(cfg['publishable_key'], o.key)
        (OUT / p).write_text(s, encoding='utf8')
    ref = cfg['project_ref'].encode()
    left = [str(p.relative_to(OUT)) for p in OUT.rglob('*') if p.is_file() and ref in p.read_bytes()]
    assert not left, ('بقي رابط خادم الإنتاج', left)
else:
    sha = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
    for p in (OUT / 'haader').rglob('*'):
        if p.is_file(): assert sha(p) == sha(R / 'docs' / p.relative_to(OUT / 'haader')), p

files = [p for p in OUT.rglob('*') if p.is_file()]
big = max(files, key=lambda p: p.stat().st_size)
assert big.stat().st_size < 25 * 1024 * 1024, ('أكبر من حد Cloudflare للملف الواحد', big)
print(OUT, len(files), 'ملفاً،', sum(p.stat().st_size for p in files), 'بايت. الخادم:', 'اختبار' if o.backend else 'الإنتاج')
