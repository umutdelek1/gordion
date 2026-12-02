# Gordion — kararlar, kaynaklar ve plan

Bu dosya ekibin ortak hafızası. Hackathon boyunca alınan kararlar burada güncellenir.
Son güncelleme: 2 Aralık 2026, akşam.

## 1. Hackathon (DeFi Hackathon · 4Vision × Team1 Türkiye)

Kurallar: [HACKATHON.md](https://hackathon.4visiontalks.com/HACKATHON.md) · Kaynaklar: https://hackathon.4visiontalks.com

| | |
|---|---|
| Kickoff | Çarşamba 2 Aralık, 19.00 İstanbul (16.00 UTC) |
| Geliştirme | Online; destek Telegram'da; takım sayfası 4Vision'da (link mail ile) |
| **Feature freeze** | **Cuma 4 Aralık akşamı** |
| Cumartesi 5 Aralık | Arkhaus İstanbul (Terrace Fulya Center 2, Kat 18, Teşvikiye): 11.00 açılış · 11.45 geliştirme/mentor |
| **Son teslim** | **Cumartesi 16.30** (takım sayfasından: repo, video, canlı demo) |
| Jüri | 16.30–18.00; takım başına **≤ 2,5 dk video + 2 dk soru**; 18.00 kazananlar kesin, akşam 4Vision Live sahnesi |

**Kesin kurallar:**
- **Kickoff öncesi kod ve var olan projeler kabul edilmiyor.** En eski proje commit'i ve bütün deploy'lar kickoff
  sonrası olmalı (kontrol ediliyor). Daha önceki bir **fikir** serbest; sıfırdan yazılır.
- Repo **şablonun fork'u** olmalı (Fork butonu, "Use this template" değil); adı değiştirilebilir. Bizim fork:
  `umutdelek1/gordion-avalanche`. **Geçmiş yeniden yazılmaz** (force-push yok).
- README şablonun bölüm yapısında kalır; `hackathon.json` eksiksiz; `node scripts/check-submission.mjs` geçmeli.
- **Canlı demo şart:** Vercel gibi bir yerde yayında, kontratlarla gerçekten çalışan frontend. Localhost/tünel olmaz.
- Mock sadece canlı çalışamayan özellik için; README bölüm 13'te ve arayüzde belirtilir.
- AI serbest; README bölüm 4'te hangi araç neyin için kullanıldı yazılır (`hackathon.json` → `aiTools`).
- Fuji yeterli; kontratlar deploy edilmiş ve explorer'da **doğrulanmış** olmalı. Repo sonuçlara kadar public.
- Teslimde hata olursa tekrar gönderilmez; kapanıştan önce Telegram grubuna yazılır.

**Puanlama (100 + 5):** Technical Execution & Security %25 · Market Need & Problem %20 · Avalanche Integration %20 ·
Business Plan %10 · UI/UX %10 · Pitch %10 · Innovation %5. Eşitlikte önce Technical, sonra Market.
**L1 bonusu +5**, üç koşulun hepsiyle: demoda L1'de gerçek işlem · L1 RPC/explorer'dan doğrulanabilir · neden C-Chain
değil de kendi L1'imiz, açıklaması.

**Jüri soruları (HACKATHON.md):** mock ile gerçek kısımlar · güvenlik riskleri · kullanıcılar · neden Avalanche ·
L1 gerekçesi · gelir · önceki çalışma · etkinlik sonrası plan ve 3 aylık hedefler.

**Video notu (organizatörden):** İdeali önce pitch deck, ardından demo; doğrudan landing page/ürün üzerinden de olur.
Problem, iş modeli ve teknik altyapı en iyi nasıl anlatılıyorsa. Sunum template'i (pptx/pdf) gönderilecek.

**Teknik:** Fuji, chain id 43113, RPC `https://api.avax-test.network/ext/bc/C/rpc`, explorer `testnet.snowtrace.io`.
Faucet: https://build.avax.network/console/primary-network/faucet. Avalanche MCP şablonda hazır. Fuji'de Uniswap
v2/v3/v4 test havuzları var: https://hackathon.4visiontalks.com/test

**Ödüller:** 1.000 $ / 600 $ / 400 $ + her biri 10.000 $ DT Cloud kredisi + Boundless kredisi; ScaleX Build Forward.
Sonrası: Team1 Mini Grant (10K $'a kadar), Accelerator (30K $'a kadar), Seed Sprint.

## 2. İsim ve hikâye

**Gordion.** Gordion düğümü Polatlı yakınındaki antik kentte; deyim olarak "meselenin özüne inmek". Bir rivayete göre
İskender düğümü kesmedi, **pimi çekti** ve iki ucu bularak çözdü. Gordion da borcu silmez: döngünün uçlarını bulur ve
tek işlemde çözer. Likidite kasasının adı bu yüzden **Pim Kasası**.

Tagline: *Gordion — tedarik zincirindeki borç düğümünü en az nakitle, tek işlemde çözer.* /
*Untie the debt knot in one transaction.*

## 3. Ürün

1. **Düğüm (netleştirme):** Borçlu onaylı faturalar → solver en az nakitle en çok borcu kapatır → tek
   `settle` işlemi, ya hep ya hiç. "Gordion'da karşılıksız çek olmaz: ya bütün zincir kapanır ya hiçbiri."
2. **Pim Kasası (yeni, asıl fark):** ERC-4626 kasa. Her üyeye, *kendisine borçlu firmaların kabul ettiği faturalar*
   karşılığında kredi limiti (LTV, örn. %50). Solver limiti bütçe gibi görür; çekiş = max(0, −net − kendi bütçe).
   Geri ödeme: üyenin sonraki round'lardaki ödemeleri önce kasaya. İlk aşamada kasayı **büyük alıcı (anchor)** doldurur;
   sonra dış DeFi yatırımcıları. Metrik: "Kasadaki her 1 €, X € borcu çözüyor" (X demo verisiyle solver'dan).
3. **Gordion L1 (yol haritası / stretch):** konsorsiyuma özel izinli L1 → borç grafiğini sadece üyeler görür; USDC
   C-Chain'den köprüyle. L1 Deployment kriterine cevap.
4. **Küçük ama değerli:** ödeme sicili (event'lerden; Pim fiyatlaması, veri avantajı) · çerçeve sözleşme hash'i
   zincirde (üye katılırken imzalar) · ödeme tokenı parametre (USDC / EURC / tokenize TL).

## 4. Pazar anlatısı ve kaynaklar

- Vadeler uzuyor: hızlı tüketimde 2021'de 45–60 gün → 2025'te 60–95 gün; dayanıklıda 110–120 gün.
  [Capital](https://www.capital.com.tr/is-dunyasi/arastirmalar/satis-var-tahsilat-yok)
- 2026 ticari geç ödeme temerrüt faizi %43. [TÜRMOB](https://www.turmob.org.tr/ekutuphane/Read/5660f659-6379-40cd-95b8-85db1d7db8ff)
- TL ticari kredi faizi %40,1 (TCMB PPK özeti 2026-05). [TCMB](https://www.tcmb.gov.tr/wps/wcm/connect/TR/TCMB+TR/PPK/PPK+Toplanti+Ozetleri/DUY2026-05)
- Takipteki alacaklarda KOBİ payı %30,4 → %34,8 (BDDK, Temmuz 2026). [Dünya](https://www.dunya.com/kose-yazisi/buyuklerin-faiz-tahkimati-kobi-carkini-kilitliyor/840000)
- **Çek:** Ocak–Ekim 2026'da ibraz edilen çek 9.492 milyar TL; karşılıksız 308 milyar TL (yıllık +%49).
  [Alomaliye / TBB Risk Merkezi](https://www.alomaliye.com/?p=194409)
- **Gerçekte döngü var mı?** Slovenya'nın zorunlu çok taraflı mahsubu (AJPES): Ocak 2025'te 1.028 borçlu ~206 M €
  bildirdi, ~4 M € kapandı; 2025 turlarında borçluların %56–59'u en az bir kısmını kapattı. Saf mahsup seyrek ağda
  sınırlı → Pim'in gerekçesi. [AJPES 2025](https://www.ajpes.si/Doc/Bonitete/Pobot/Pobot-obvezni-Porocila_2025.pdf)
- **Rakip = kanıt:** Cycles 6,4 M $ yatırım aldı (Mayıs 2026); Cycles Pay açık betada ~20 işletme gerçek fatura
  gönderdi; ürünler Arc'a taşındı. "Arc'ın Cycles'ı var, Avalanche'ınki Gordion olsun."
  [IBS Intelligence](https://ibsintelligence.com/ibsi-news/cycles-raises-6-4m-to-expand-clearing-network-for-digital-asset-markets/) ·
  [High Stakes](https://highstakes.ch/blog/cycles-is-moving-to-arc-what-it-means) ·
  [Arc](https://community.arc.io/home/blogs/arc-cycles-multilateral-clearing-and-settlement-on-arc-2026-07-17)

**Düzenleme (jüri mutlaka sorar):** TCMB yönetmeliği kripto varlıkların ödemelerde doğrudan/dolaylı kullanımını
yasaklıyor ([Resmî Gazete metni](https://www.turmob.org.tr/arsiv/mbs/resmigazete/31456-31456-1.pdf)). Cevabımız:
Türkiye'de bugün **mahsup modu** (para hareket etmez; hukukçu görüşü gerekir, bunu açıkça söylüyoruz) · nakit ve Pim
önce AB'de (EURC MiCA uyumlu, Avalanche'ta mevcut: [Circle](https://www.circle.com/eurc)) · Türkiye'de tam mod
**Dijital TL** ile: TCMB dijital TL'yi kripto varlık değil TL'nin dijital biçimi olarak tanımlıyor; 2026'da aracı
kurumlar ve seçilen projeler sisteme bağlanıyor; ekosistem çağrısında 85 başvurudan 23'ü test aşamasına alındı.
[NTV](https://www.ntv.com.tr/ntvpara/dijital-turk-lirasinda-son-asamaya-gelindi-1699059) ·
[Türkiye Gazetesi](https://www.turkiyegazetesi.com.tr/ekonomi/turkiyenin-yerli-bitcoininde-yeni-asama-dijital-turk-lirasinda-test-sureci-1806938)

**İş modeli:** kapanan borç üzerinden küçük oran (örn. binde 1; kıyas: ~%40 kredi faizi) · Pim Kasası marjı ·
konsorsiyum L1 kurulum + lisans. İlk müşteri: tek bir büyük alıcının tedarikçi ağı ya da bir OSB'deki sektör kümesi.

## 5. Jüri soru-cevap

| Soru | Cevap |
|---|---|
| Neden blokzincir? | Merkezi takas kurumu olmadan: operatör dahil kimse parayı hareket ettiremez, kapanış ya hep ya hiç, her round herkesçe denetlenebilir. |
| Kripto ödeme yasağı? | Türkiye'de mahsup modu; nakit bacağı Dijital TL ile; kontrat token-bağımsız. |
| Gerçekte döngü var mı? | AJPES: katılan borçluların yarısından fazlası fayda görüyor; saf mahsubun yetmediği yerde Pim. |
| Pim kredisi batarsa? | Limit kabul edilmiş alacaklarla sınırlı, vadesi bir round, geri ödeme otomatik; ilk LP tedarikçilerini tanıyan anchor. |
| Operatör kötü niyetli olursa? | Parayı hareket ettiremez, faturayı değiştiremez; sahte firmaya karşı borçlu onayı + itiraz süresi + zincirde sözleşme. |
| Solver en iyisini mi buluyor? | Deterministik; zincir geçerliliği kontrol eder; audit sayfası solver'ı tarayıcıda yeniden çalıştırır. |
| Daha önce başladınız mı? | Kod ve deploy'ların hepsi kickoff sonrası (commit geçmişi ve deploy tx'leri). Fikir daha önceki bir prototipten; kod sıfırdan. |
| Cycles'tan farkınız? | E-fatura tabanlı borçlu onayı · döngüye kilitli Pim kredisi · konsorsiyum L1 · Türkiye çek/vade pazarı. |

## 6. Kapsam

- **Mutlaka:** Solidity kontrat (Düğüm + basit Pim Kasası) · Foundry saldırı testleri · Fuji deploy + Snowtrace
  doğrulama · solver (etkinlikte sıfırdan yazılıyor) · arayüz (sıfırdan; Gordion markası, Türk tekstil zinciri demo
  verisi, Pim ekranı) · cüzdansız sandbox (relayer yerine yeni cüzdanlara test AVAX "damlatma") · audit sayfası.
- **Vakit kalırsa:** Gordion L1 testnet + köprü · UBL-TR parser · ödeme sicili ekranı.
- **Yol haritası (demoya girmez):** yapay zekâ asistanı · tokenize alacak pazarı · kasadaki boş paranın Aave'de
  değerlendirilmesi.

## 7. Video akışı (≤ 2:30)

| Süre | İçerik |
|---|---|
| 0:00–0:15 | Gordion düğümü: İskender pimi çeker |
| 0:15–0:35 | Problem: çek zinciri, 308 milyar TL karşılıksız çek, %40 kredi faizi |
| 0:35–1:05 | Demo Round 1: Türk tekstil zincirinde döngüler nakitsiz kapanır |
| 1:05–1:35 | Demo Pim: bir halka ödeyemiyor, kasa pimi çekiyor, zincirin tamamı kapanıyor |
| 1:35–1:50 | Karşılıksız çek denemesi → `BudgetDeficit` |
| 1:50–2:30 | Audit ekranı, iş modeli, Cycles karşılaştırması, "Avalanche'ın netleştirme katmanı" |

Video **cuma** çekilir (feature freeze öncesi); yedek kayıt da hazırlanır.

## 8. Takvim

| Zaman | İş |
|---|---|
| Çarşamba gece | ✅ Kontratlar + 27 test · solver (sıfırdan) · deploy script'i |
| Perşembe | Fuji deploy + doğrulama · frontend (sıfırdan) · Vercel |
| Cuma | Uçtan uca demo, README/`hackathon.json`, video; **akşam feature freeze** |
| Cumartesi | Sadece sunum hazırlığı, `check-submission` ve teslim (16.30) |

## 9. Açık işler

- [x] Paket kurulum izni (Foundry/npm).
- [ ] Eski `umutdelek1/gordion` reposunun durumu (silinsin mi?).
- [ ] `hackathon.json` → `team` (1–3 kişi: ad, GitHub, rol).
- [ ] Ekip rolleri (kim Solidity, kim frontend, kim pitch).
- [ ] 3–5 kullanıcı görüşmesi (üretici/tedarikçi + mali müşavir); bir alıntı veya niyet mektubu.
- [ ] Cuma sabahı pre-hackathon formu.
- [ ] Domain ve sosyal hesap adları (`gordion`).
- [ ] Organizatörün pptx/pdf template'i gelince deck.
