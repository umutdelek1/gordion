import time
from playwright.sync_api import sync_playwright
A='/tmp/shots'; U='http://localhost:3100'
def top(pg, text):
    el=pg.get_by_role('heading', name=text).first
    el.evaluate("e=>window.scrollTo(0, e.getBoundingClientRect().top+scrollY-28)"); pg.wait_for_timeout(700)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/usr/bin/google-chrome")
    pg=b.new_context(viewport={"width":1440,"height":900}, device_scale_factor=1).new_page()
    def go(path, wait=None):
        pg.goto(U+path); 
        if wait: pg.wait_for_selector(f"text={wait}", timeout=60000)
        pg.wait_for_timeout(2500)
    go('/vault','Kasanın geçmişi'); pg.screenshot(path=f'{A}/vault.png')
    go('/', None); pg.wait_for_timeout(1500); pg.screenshot(path=f'{A}/landing.png')
    go('/audit','3/3 tur'); pg.screenshot(path=f'{A}/audit.png')
    go('/sandbox','Hepsini dene')
    top(pg,'Ya şöyle olsaydı?'); pg.screenshot(path=f'{A}/sandbox-whatif.png')
    top(pg,'Saldırı masası'); pg.get_by_role("button", name="Hepsini dene").click(); pg.wait_for_timeout(9000)
    top(pg,'Saldırı masası'); pg.screenshot(path=f'{A}/sandbox-attacks.png')
    go('/play','Canlı dene')
    pg.get_by_role("button", name="Başla", exact=True).click()
    pg.wait_for_selector("text=Operatör ve altı firma test AVAX", timeout=60000)
    pg.get_by_role("button", name="Otomatik oynat").first.click()
    pg.wait_for_selector("text=Teyel Konfeksiyon için €22.000 kredi açar", timeout=180000)
    pg.wait_for_timeout(600); top(pg,'2. tur: nakit ve Pim'); pg.screenshot(path=f'{A}/play-round2.png')
    pg.wait_for_selector("text=Kümemi denetle", timeout=180000); pg.wait_for_timeout(1500)
    pg.get_by_role("button", name="Kümemi denetle").or_(pg.get_by_role("link", name="Kümemi denetle")).first.click()
    pg.wait_for_selector("text=3/3 tur eşleşti", timeout=60000); pg.wait_for_timeout(800)
    top(pg,'Sonuç ve denetim'); pg.screenshot(path=f'{A}/play-result.png')
    b.close()
