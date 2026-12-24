"""شعار منصة حاضر: يحل محل شعار المؤسسة في واجهات المنصة (الدخول، القائمة، بوابة المتدرب، عرض QR).

النماذج والتقارير الرسمية المطبوعة وملفات Word تبقى بشعار المؤسسة (LOGO وLOGO_MARK).
لتغيير الشعار: يُستبدل src/brand/logo.svg وsrc/brand/mark.svg ثم يُعاد البناء.
"""
import base64, pathlib, re

B = pathlib.Path(__file__).resolve().parent.parent / 'src/brand'
uri = lambda n: 'data:image/svg+xml;base64,' + base64.b64encode((B / n).read_bytes()).decode()

CSS = '''
/* ---------- شعار حاضر ---------- */
.brand b,.gatebrand b{font-size:0!important;background:url("%s") center/cover no-repeat!important}
.brand b::before,.gatebrand b::before{display:none!important}
#gate .gatebrand b{display:none!important}
'''


def apply(s):
    """يُستدعى بعد تجميع الصفحة كلها."""
    logo, mark = uri('logo.svg'), uri('mark.svg')
    old = '<div class="lgplate"><img src="${LOGO}" alt="${LOGO_ALT}">'
    assert s.count(old) >= 2, s.count(old)
    s = s.replace(old, '<div class="lgplate"><img src="${BRAND_LOGO}" alt="شعار منصة حاضر">')
    s, n = re.subn(r'(<aside id="side"><div class="lgplate"><img src=")[^"]+(" alt=")[^"]+"',
                   lambda m: m[1] + logo + m[2] + 'شعار منصة حاضر"', s)
    assert n == 1, n
    assert s.count('<script>\nconst LOGO=') == 1
    s = s.replace('<script>\nconst LOGO=', f'<script>\nconst BRAND_LOGO="{logo}";\nconst LOGO=')
    end = '</style>\n<div id="gate"'
    assert s.count(end) == 1
    s = s.replace(end, CSS % mark + end)
    t = '<title>منصة حاضر</title>'
    assert s.count(t) == 1
    return s.replace(t, f'{t}\n<link rel="icon" type="image/svg+xml" href="{mark}">')
