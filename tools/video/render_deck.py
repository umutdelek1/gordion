import re, sys, os
from playwright.sync_api import sync_playwright
D='/home/claude/deck5/project'; OUT='/home/claude/video/deck'; FONTS='/home/claude/video/fonts'
css=open(f'{D}/deck.css').read()
faces=f"""
@font-face{{font-family:'Instrument Serif';src:url('file://{FONTS}/instrument-serif-latin-400-normal.woff2') format('woff2');unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD;}}
@font-face{{font-family:'Instrument Serif';src:url('file://{FONTS}/instrument-serif-latin-ext-400-normal.woff2') format('woff2');unicode-range:U+0100-02AF,U+0304,U+0308,U+0329,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF;}}
@font-face{{font-family:'Inter';font-weight:100 900;src:url('file://{FONTS}/inter-latin-wght-normal.woff2') format('woff2');unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD;}}
@font-face{{font-family:'Inter';font-weight:100 900;src:url('file://{FONTS}/inter-latin-ext-wght-normal.woff2') format('woff2');unicode-range:U+0100-02AF,U+0304,U+0308,U+0329,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF;}}
"""
ids=sys.argv[1].split(',')
FR=int(sys.argv[2]) if len(sys.argv)>2 else 42
with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/usr/bin/google-chrome")
    pg=b.new_page(viewport={"width":1920,"height":1080})
    for i in ids:
        sec=re.sub(r'<aside>.*?</aside>','',open(f'{D}/slides/{i}.html').read(),flags=re.S)
        html=f"<html><head><style>{faces} html,body{{margin:0;background:#0a0908}} section{{width:1920px;height:1080px;box-sizing:border-box;position:relative;overflow:hidden}} {css}</style></head><body>{sec}</body></html>"
        open('/tmp/slide.html','w').write(html)
        pg.goto('file:///tmp/slide.html'); pg.evaluate("document.fonts.ready"); pg.wait_for_timeout(300)
        pg.evaluate("document.getAnimations().forEach(a=>a.pause())")
        os.makedirs(f'{OUT}/{i}',exist_ok=True)
        for f in range(FR):
            t=f*1000/30
            pg.evaluate(f"document.getAnimations().forEach(a=>{{a.currentTime={t}}})")
            pg.screenshot(path=f'{OUT}/{i}/f{f:03d}.jpg', type='jpeg', quality=92)
        print(i, FR, flush=True)
    b.close()
