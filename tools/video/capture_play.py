import time, json, os, sys
from playwright.sync_api import sync_playwright
OUT='/home/claude/video/cap/play'; os.makedirs(OUT, exist_ok=True)
log=[]
def shot(pg, tag=''):
    t=time.time()-T0
    n=len(log); p=f'{OUT}/{n:05d}.jpg'
    pg.screenshot(path=p, type='jpeg', quality=92)
    log.append({'i':n,'t':round(t,3),'tag':tag})
with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/usr/bin/google-chrome")
    ctx=b.new_context(viewport={"width":1280,"height":720}, device_scale_factor=1.5)
    pg=ctx.new_page()
    pg.goto("http://localhost:3100/play"); pg.wait_for_timeout(3000)
    T0=time.time()
    for _ in range(15): shot(pg,'intro')
    pg.get_by_role("button", name="Başla", exact=True).click()
    t_end=time.time()+25
    while time.time()<t_end:
        shot(pg,'gas')
        if pg.locator("text=Operatör ve altı firma test AVAX").count()>0: break
    for _ in range(8): shot(pg,'gasdone')
    pg.get_by_role("button", name="Otomatik oynat").first.click()
    t_end=time.time()+300
    done=False; flags=''
    while time.time()<t_end:
        shot(pg,'auto'+flags)
        if len(log)%6==0:
            txt=pg.inner_text("body")
            flags=''.join(str(n) for n in (1,2,3) if f'{n}. tur: borç kapandı' in txt)
            if pg.locator("text=Kümemi denetle").count()>0:
                done=True; break
    for _ in range(30): shot(pg,'end')
    pg.get_by_role("link", name="Kümemi denetle").or_(pg.get_by_role("button", name="Kümemi denetle")).first.click()
    t_end=time.time()+6
    while time.time()<t_end: shot(pg,'audit')
    for k in range(90):
        pg.mouse.wheel(0,14); shot(pg,'auditscroll')
    for _ in range(20): shot(pg,'audit2')
    pg.goto("http://localhost:3100/sandbox"); pg.wait_for_timeout(1500)
    btn=pg.get_by_role("button", name="Hepsini dene")
    btn.scroll_into_view_if_needed(); pg.mouse.wheel(0,-120); pg.wait_for_timeout(400)
    for _ in range(10): shot(pg,'sandbox')
    btn.click()
    t_end=time.time()+20
    while time.time()<t_end:
        shot(pg,'attacks')
        if len(log)%10==0: pg.mouse.wheel(0,40)
    for _ in range(15): shot(pg,'attacksend')
    json.dump(log, open(f'{OUT}/log.json','w'))
    print('frames',len(log),'done',done,'secs',round(time.time()-T0,1))
    b.close()
