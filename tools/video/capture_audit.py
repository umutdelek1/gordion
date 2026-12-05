import time, json, os
from playwright.sync_api import sync_playwright
OUT='/home/claude/video/cap/audit'; os.makedirs(OUT, exist_ok=True)
log=[]
def shot(pg,tag):
    n=len(log); pg.screenshot(path=f'{OUT}/{n:05d}.jpg', type='jpeg', quality=92); log.append({'i':n,'t':round(time.time()-T0,3),'tag':tag})
with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/usr/bin/google-chrome")
    pg=b.new_context(viewport={"width":1280,"height":720}, device_scale_factor=1.5).new_page()
    pg.goto("http://localhost:3100/audit"); pg.wait_for_selector("text=3/3 tur", timeout=60000); pg.wait_for_timeout(1500)
    T0=time.time()
    for _ in range(25): shot(pg,'top')
    for _ in range(120): pg.mouse.wheel(0,6); shot(pg,'scroll')
    for _ in range(15): shot(pg,'hold')
    json.dump(log, open(f'{OUT}/log.json','w')); print(len(log), round(time.time()-T0,1))
    b.close()
