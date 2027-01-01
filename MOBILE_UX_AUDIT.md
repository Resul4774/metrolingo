# MetroLingo mobil UX denetimi

**Öncelik sırası** — Önce kart puanlarını ve klavye açıkken yanıtı görünür tutun. Ardından çizim araçlarını ve Japonca cümle kurmayı düzeltin. Hareket hâlinde en pahalı kesinti, her yanıttan sonra aynı düğmeyi yeniden aramak. N2 kartında puan vermek için 297 px, N1 çiziminde “Oldu”yu tamamen görmek için 141 px kaydırmak gerekiyor.

## Ekrana Sığma ve Uzunluk Sorunları (360×740 & 390×844)

### Kapsam ve ölçüm yöntemi

- Git `92329a6`, `npm run build` ardından yerel Vite üretim önizlemesi, Playwright ve Chrome 159. Windows üzerinde Android kullanıcı aracısı, mobil görünüm, dokunma ve 3× piksel oranı kullanıldı. İki boyutun her birinde uygulamanın açık ve koyu temaları ayrı oturumlarda çalıştırıldı. Japoncada Furigana ve Romaji açık. Tablo çiftlerinde **önce 360×740, sonra 390×844** gelir. Aynı geometriyi veren temalar birlikte gösterildi.
- Sayılar CSS pikselidir ve en yakın tam sayıya yuvarlandı. **H** belgenin toplam yüksekliği (`scrollHeight`), **Y** ilgili düğmenin alt kenarıdır (`getBoundingClientRect().bottom`). Sabit menü 69 px kaplıyor. Menü varsa görünür sınır **671 / 775**, tam ekran kart ve dil bilgisinde **740 / 844**. Pozitif taşma, düğmenin tamamını görmek için gereken en az kaydırmadır. Son 12 px içinde kalan düğmeleri ayrıca riskli saydım. Bu, denetim için seçilen bir konfor payı.
- Gerçek içerik `src/data/curriculum/*.ts`, `src/data/en/*.json` ve `src/data/jp/*.json` içinden alındı. Tekrarlanabilirlik için tecrit edilmiş tarayıcı profillerinde `src/engine/session.ts` biçiminde oturum taslakları kullanıldı. Soru sırası sabitlendi. Kart çevirme, parça seçimi, cevap gönderme ve sözcük açma üretim arayüzünde sınandı. Ölçümler tüm olası ilerleme kayıtlarını kapsamaz.
- Her düzeyde uzun kart örneği alanların toplam metin uzunluğuyla, dil bilgisi örnekleri tamamlanmış cümle uzunluğuyla seçildi. Hikâyelerde ilk soru açık, çeviriler kapalı. Kana bölümünde kendi alıştırmaları ölçüldü. Dinlemede yerel ses listesi ve dinlenmiş durum simüle edildi. Ses kalitesi, fiziksel Gboard, sistem hareketleri ve gerçek cihaz performansı doğrulanmadı. Android yazı tipi ve sistem çubukları satır kırılımlarını değiştirebilir.

### P0 · Kartı çevirince puanlama kayboluyor

`src/modules/flashcards/Session.tsx` ve `src/style.css` içindeki `.flash`, `.face`, `.practice-actions`, `.ratings`.

Ön yüzlerin tamamında H 740 / 844, cevap düğmesinin Y değeri 716 / 820. Arka yüzde uzun örnek, okunuş, çeviri ve ses araçları puanların önünde birikiyor. Alt menü bu oturumlarda yok.

| Düzey ve örnek | Arka yüz H | Puanlama Y | Taşma |
|---|---:|---:|---:|
| A1 Thank you, A2 disagree, B1 I see your point | 740 / 844 | 716 / 820 | 0 / 0 |
| B2 a steep learning curve | 802 / 844 | 778 / 820 | 38 / 0 |
| C1 an actionable recommendation | 887 / 859 | 863 / 835 | 123 / 0 |
| Kana を | 872 / 844 | 848 / 820 | 108 / 0 |
| N5 果物 | 890 / 890 | 866 / 866 | 126 / 22 |
| N4 連れて来る | 947 / 947 | 923 / 923 | 183 / 79 |
| N3 通り過ぎる | 976 / 976 | 952 / 952 | 212 / 108 |
| N2 他方 | 1061 / 1061 | 1037 / 1037 | **297 / 193** |
| N1 更迭 | 1034 / 1006 | 1010 / 982 | **270 / 138** |

C1 standart boyutta yalnızca 9 px payla sığıyor. N1 küçük ekranda puanların **üst** kenarı bile y=952. Puanları güvenli alanın üzerinde sabit tutun. Anlam ve ilk örnek önde kalsın, ek okunuşları tek dokunuşla açın. Kart içeriği kayarken son çevirinin puan satırının arkasına girmemesi için gerçek satır yüksekliği kadar yer ayırın.

### P1 · Dil bilgisi, seçim öncesi ve sonrası

`src/modules/grammar/Grammar.tsx` içindeki `Question` ve `src/style.css` içindeki `.grammar-built`, `.grammar-bank`, `.grammar-controls`.

Boşluk doldurma, boş cümle kurma ve klavyesiz yazma örneklerinde H 740 / 844, son seçenek veya “Kontrol Et” Y 706 / 810. B2’de 102 karakterlik boşluk doldurma cümlesi de sığdı. Aşağıda **dolu** cümle kurma, yanlış boşluk yanıtı ve doğru kurma yanıtı karşılaştırılıyor.

| Düzey | Kurma örneği, karakter | Dolu H | Kontrol Et Y | Boşluk geri bildirimi H | Kurma geri bildirimi H |
|---|---|---:|---:|---:|---:|
| A1 | there-is-are/3 · 32 | 740 / 844 | 706 / 810 | 740 / 844 | 740 / 844 |
| A2 | polite-requests/3 · 31 | 740 / 844 | 706 / 810 | 740 / 844 | 740 / 844 |
| B1 | relative-clauses/3 · 43 | 740 / 844 | 706 / 810 | 759 / 844 | 740 / 844 |
| B2 | b2-past-perfect/3 · 63 | 740 / 844 | 706 / 810 | 827 / 844 | 761 / 844 |
| C1 | c1-discourse-cohesion/3 · 85 | 740 / 844 | 706 / 810 | 801 / 844 | 832 / 844 |
| N5 | before-after/3 · 17 | 790 / 844 | 756 / 810 | 896 / 879 | 900 / 898 |
| N4 | n4-tari/3 · 20 | 814 / 844 | 780 / 810 | 933 / 927 | 924 / 902 |
| N3 | n3-habits/3 · 19 | 768 / 844 | 734 / 810 | 981 / 975 | 902 / 903 |
| N2 | n2-also/3 · 19 | 810 / 844 | 776 / 810 | 1027 / 1040 | 920 / 898 |
| N1 | n1-at-that-point/3 · 21 | 814 / 844 | 780 / 810 | 1052 / 1036 | 948 / 946 |

- **Tüm ileri düzey kurma soruları** doğru sırayla doluyken 360’ta taşanlar B2 0/12, C1 0/10, N2 6/8, N1 8/8. 390’da 0/38. N2’de sığanlar `n2-cannot/3` ve `n2-as-soon/3`. N5 örneğinde 16 px, N4’te 40 px taşıyor. N3’te yalnızca 6 px pay var.
- C1’in dört parçası sığıyor. N1’de üç parçanın seçilmiş ve pasif kopyaları aynı anda yer tutuyor. Örnek parça yüksekliği 83 px. Seçilen parçanın bankadaki kopyasını küçültün, geri alma işlevini kurulan cümlede koruyun. Son seçimde “Temizle” ve “Kontrol Et” sabit kalsın.
- **Geri bildirim farklı bir sorun.** Uygulama “Devam Et”e odaklanıp otomatik kaydırıyor. Düğme sonunda Y 716 / 820’de görünür. N1 yanlış boşluk yanıtında sayfa 312 / 192 px, doğru kurmada 208 / 102 px sıçrıyor. Soruyla açıklamayı aynı anda takip etmek güçleşiyor. Yanıtlandıktan sonra seçenekleri tek satır özete indirin ve açıklamayı aynı yerde gösterin. Doğru yazma yanıtında klavye kapatılınca H 740 / 844.

### P0 · Çizim ve Kana

`src/modules/practice/DrawingBoard.tsx`, `src/modules/practice/Kana.tsx`, `src/modules/practice/practice.css`, `src/style.css`. Aşağıdaki Y değerleri ilk açılışta, çizgi çizmeden önceki araç konumlarıdır. N5–N1 için Yol’daki ilk karakter kullanıldı.

| Ekran | H | Temizle Y | Oldu Y | Menü sınırını aşan bölüm, Oldu |
|---|---:|---:|---:|---:|
| Serbest Hiragana | 788 / 844 | 570 / 606 | 621 / 657 | 0 / 0 |
| Serbest N1 裁 | 924 / 929 | 706 / 712 | 757 / 763 | 86 / 0 |
| Yol N5 人 | 949 / 959 | 731 / 741 | 782 / 792 | 111 / 17 |
| Yol N4 会 | 923 / 959 | 706 / 741 | 757 / 792 | 86 / 17 |
| Yol N3 担 | 949 / 984 | 731 / 767 | 782 / 818 | 111 / 43 |
| Yol N2 議 | 949 / 959 | 731 / 741 | 782 / 792 | 111 / 17 |
| Yol N1 裁 | 979 / 984 | 761 / 767 | 812 / 818 | **141 / 43** |

360’ta tüm Kanji örneklerinde “Temizle” de menü sınırının altında kalıyor. 390’da N3 ve N1’de aralık 8 px, serbest N1’de “Oldu” için 12 px. N1 Yol’da küçük ekran tuvali y=709’da bitiyor, son 38 px menünün arkasında. Çizim sırasında tür, seviye ve uzun açıklamayı tek satırlık açılır seçicide toplayın. Tuval ve iki araç satırını birlikte görünür tutun.

**Kana testi** — Hiragana sorusunda H 740 / 844, son seçenek Y 517 / 524. Yanıtla birlikte H 782 / 844, “Sonraki Soru” Y 611 / 618. Küçük ekranda fazladan 42 px belge yüksekliği var ama sonraki soru için kaydırma gerekmiyor.

### P1 · Dinleme alıştırması

`src/modules/practice/Listening.tsx` ve `src/engine/tts.ts`. Her düzeyde en uzun hikâye cümlesiyle üç uzun Türkçe çeldirici birlikte denendi. Bu, rastgele bir turun ortalamasından daha zorlayıcı bir yerleşim. İkinci soruda yanlış yanıt sonrası durum da ölçüldü.

| Düzey | Soru H | Yanıt sonrası H | İlk Dinle düğmesinin üstü | Yanıt sonrası toplam otomatik kaydırma |
|---|---:|---:|---:|---:|
| A1 | 884 / 863 | 1070 / 1049 | 293 / 374 | 265 / 139 |
| A2 | 956 / 935 | 1166 / 1145 | 221 / 349 | 361 / 235 |
| B1 | 956 / 959 | 1190 / 1193 | 221 / 325 | 385 / 283 |
| B2 | 1100 / 1055 | 1358 / 1313 | 77 / 229 | 553 / 403 |
| C1 | 1148 / 1127 | 1430 / 1409 | **29 / 157** | 625 / 499 |
| N5 | 894 / 897 | 1108 / 1110 | 341 / 432 | 302 / 201 |
| N4 | 990 / 969 | 1247 / 1226 | 245 / 373 | 442 / 316 |
| N3 | 1038 / 1017 | 1295 / 1274 | 197 / 325 | 490 / 364 |
| N2 | 1062 / 1017 | 1319 / 1274 | 173 / 325 | 514 / 364 |
| N1 | 1158 / 1113 | 1461 / 1415 | 77 / 229 | 655 / 506 |

Panelin sonuna otomatik kaydırma “Sonraki Soru”yu Y 634–635 / 737–738’de tutuyor. N1’de ilk kaydırma 353 / 203 px, yanıt sonrası buna 302 / 303 px daha ekleniyor. C1’de sesi tekrarlamak için başparmak ekranın en üstüne gidiyor. Oynatma ve yavaşlatmayı altta sabitleyin, yanıt gelince aynı alanı “Sonraki Soru”ya ayırın. 360’ta B1 seçeneğinde 8 px, N1 seçeneğinde 10 px iç yatay taşma ölçüldü. Uzun kelimelerde satır kırmayı etkinleştirin. Belge genişliği değişmedi.

### P2 · Okuma ve sözcük alt paneli

`src/modules/reading/Reading.tsx` ve `src/modules/reading/reading.css`. 29 İngilizce ve 31 Japonca hikâyenin tümü açıldı. Aşağıda düzey başına kaynak metni en uzun örnek var. Karakter sayısı, cümlelerin son işaretlerini içeriyor. Her hikâyede alanlarının toplamı en uzun sözcük grubuna dokunuldu.

| Düzey · hikâye kimliği | Karakter | Okuma H | Alt panel yüksekliği |
|---|---:|---:|---:|
| A1 bakery-bag | 286 | 2262 / 2262 | 326 / 302 |
| A2 changed-class | 338 | 2416 / 2379 | 376 / 332 |
| B1 two-routes | 519 | 2653 / 2674 | 400 / 400 |
| B2 b2-spare-parts | 682 | 2972 / 3051 | 430 / 400 |
| C1 c1-quiet-carriage | 799 | 3074 / 3148 | 473 / 400 |
| N5 n5-library | 84 | 2114 / 2152 | 290 / 290 |
| N4 n4-cooking | 168 | 2729 / 2776 | 339 / 339 |
| N3 n3-picnic | 196 | 2871 / 2955 | 393 / 393 |
| N2 n2-library | 218 | 2890 / 2948 | 462 / 393 |
| N1 n1-roof-garden | 272 | 3300 / 3421 | 492 / 492 |

C1 ve N1 aynı zamanda kendi dillerinde en yüksek sayfalar. Yol üzerinden tüm sorular doğru tamamlandığında C1 H 3919 / 3972, “Yola dön” belge içinde y=3704 / 3757. N1 H 4188 / 4245, dönüş y=3972 / 4029. Uzun okuma doğal olarak kaydırmalı. Hedef, metni sıkıştırmadan kaldığı cümleyi ve soruları kolay bulmak.

Panel gerçek bir modal pencere. Alttaki gezinme çubuğu etkileşim dışı kalıyor. “Desteme Ekle” Y **721 / 825**, alt kenara 19 px payla her örnekte görünür. N1 paneli küçük ekranda yüksekliğin yaklaşık %66’sını kaplıyor. Açıldığında seçili ifadeyi üstte kalan alana hizalayın, kapanınca aynı cümleye dönün. Bağlamı korumak için uzun notu kademeli açmak yeterli.

## Tek Elle Kullanım, Klavye ve Dokunma Ergonomisi

### P0 · Klavye açıldığında kontrol düğmesi kayboluyor

`src/modules/grammar/Grammar.tsx` içindeki `.grammar-typing` ve `src/style.css`. Girişe odaklanıp uzun doğru cevabı doldurdum. Görünümü %40 kısaltarak **360×444 ve 390×506** yaptım. İlk durumda sayfa kayması 0. Gerçek klavyenin yalnızca görsel görünümü daralttığı veya aday satırı eklediği cihazlarda sonuç değişebilir.

| Düzey | Klavye açık H | Giriş altı Y | Kontrol Et Y | Görünür sınırın altında |
|---|---:|---:|---:|---:|
| A1 | 486 / 506 | 384 / 404 | 452 / 472 | 8 / 0 |
| A2 | 514 / 515 | 412 / 413 | 480 / 481 | 36 / 0 |
| B1, B2 | 514 / 506 | 412 / 404 | 480 / 472 | 36 / 0 |
| C1 | 510 / 511 | 408 / 409 | 476 / 477 | 32 / 0 |
| N5 | 596 / 598 | 465 / 466 | 562 / 564 | 118 / 58 |
| N4, N3, N1 | 600 / 602 | 469 / 470 | 566 / 568 | **122 / 62** |
| N2 | 596 / 574 | 465 / 442 | 562 / 540 | 118 / 34 |

- Kompakt ekranda **10 düzeyin 10’unda**, standartta **5 Japonca düzeyin tamamında** düğmenin bir bölümü görünmüyor. N1’de 58 px’lik düğmenin tamamı iki boyutta da dışarıda. 360’ta giriş alanının kendisi de 25 px kesiliyor.
- Giriş 17 px yazı ve 52 px yükseklikte. C1’in 57 karakterlik yanıtında iç genişlik 456 px, görünür genişlik 302 / 329 px. Yazının başını kontrol etmek için yatay hareket gerekiyor. En çok iki satıra büyüyen bir yanıt alanını, kısaltılmış soru başlığıyla birlikte deneyin.
- Odakta sessiz mod ve okunuş seçeneklerini tek menüye alın. Giriş ve gönderme düğmesini klavyenin hemen üstünde, gerçek görünür yüksekliğe göre taşıyın. Mevcut Enter gönderimi çalıştı. Japonca aday seçimi sürerken Enter’ın yanlışlıkla gönderim yapmadığını gerçek IME ile doğrulayın.

### Başparmak erişimi ve yanlış dokunma

| Kontrol | Ölçüm | Hareket hâlinde yorum |
|---|---|---|
| Kart kapatma ve tema | 44×44, üst y=17. Tema x=300 / 328, kapatma x=16 / 18 | Sağ elle sol üst köşe uzak. Tur sonlandırma seyrek olduğu için önceliği düşük. Sık kullanılan ses tercihini aşağı taşıyın. |
| N1 dil bilgisi | Sessiz mod y=77–121, okunuşlar y=154–199 | Klavye açıkken tek elle erişmek zor. Seçenekleri oturum boyunca hatırlayın. |
| Puanlar | 76×58 / 83×58, aralık 8 | Boyut yeterli. Hareket sırasında komşu puana basılırsa kısa bir geri alma sunun. |
| Seviye ve parçalar | Japonca seviye 50×44 / 54×44, aralık 6. C1 ilk parça 360’ta 309×44, parça aralığı 7 | Alt sınır karşılanıyor. Düğmeleri küçültmek yerine pasif kopyaları kaldırın. |
| Menü ve Kana | Menü hedefi 72×68 / 78×68. 360’ta son Kana seçeneği 144×48 | Menü yeterince büyük olduğu için hemen üstündeki çizim araçlarıyla karışma riski var. |
| Çizim | Tuval 250×250 / 285×285. Soldan 55 / 53 px, sağdan yaklaşık 55 / 52 px | Kenardan başlayan geri hareketi için doğrudan çakışma gözlenmedi. Tuvalde `touch-action: none` var. Kaydırmayı tuvalden başlatmak çizgi bırakabilir. Yan boşlukları koruyun. |

Taranan görünür düğme, bağlantı, seçim ve girişlerde yuvarlanmış kutu boyutlarından biri 44 px altına düşen hedef bulunmadı. `src/style.css` genel tabanı 44 px. Bu sonuç, menünün kapattığı bir düğmenin kullanılabildiği anlamına gelmez. Erişim değerlendirmesi ekran koordinatlarına dayanıyor. Sağ ve sol elle sallantılı ortamda kullanıcı testi yapılmadı.

## Büyük İçerikte Gezinme ve Akış İyileştirmeleri

### P1 · Yol

`src/data/curriculum/Path.tsx`, `src/data/curriculum/*.ts`, `src/main.tsx`. Bu derlemede İngilizcede **27**, Japoncada **27** ünite var. Aynı anda seçili seviyenin 2–6 ünitesi açılıyor. Sayfa yüksekliğine yolun altındaki hedefler, desteler ve kısayollar da dahil. Son adımın konumu bu yüzden ayrı gösterildi.

| Seviye | Ünite · adım | Sayfa H | Son adımın altı |
|---|---:|---:|---:|
| A1 | 5 · 36 | 3917 / 3811 | 2883 / 2777 |
| A2 | 5 · 32 | 3723 / 3617 | 2689 / 2583 |
| B1 | 6 · 36 | 4595 / 4478 | 3156 / 3039 |
| B2 | 6 · 36 | 4671 / 4513 | 3129 / 2993 |
| C1 | 5 · 30 | 4240 / 4199 | 2778 / 2737 |
| Kana | 2 · 10 | 2440 / 2448 | 1163 / 1171 |
| N5 | 6 · 58 | 5480 / 5336 | 4203 / 4059 |
| N4 | 6 · 44 | 5165 / 5116 | 3402 / 3353 |
| N3 | 5 · 35 | 4636 / 4568 | 2954 / 2886 |
| N2 | 4 · 28 | 4145 / 4033 | 2544 / 2432 |
| N1 | 4 · 28 | 4063 / 4014 | 2462 / 2413 |

N5 son adımı göstermek için 3532 / 3284 px yol var. Önceki oturumun başlığı değiştiğinde N5 ikinci ölçümde 33 px kısaldı. Mevcut “Kaldığın Yerden Devam Et” doğrudan başlangıç için iyi. Yolun tamamını inceleyen kişiye de **“Etkin üniteye git”** sunun. Tamamlanan üniteleri özetleyin, etkin üniteyi açık bırakın. Geri dönüşte `aria-current` satırına veya son konuma dönün. Kullanıcı listede gezinirken kendiliğinden başa çekmeyin.

### P1 · Tekrar, Pratik ve Okuma

| Liste | İngilizce adet ve H | Japonca adet ve H | Öneri |
|---|---|---|---|
| Tekrar | 22 deste · 2737 / 2715 | 28 deste · 3262 / 3262 | Vadesi gelenler ve son kullanılanlar başta, kalanlar seviye başlıkları altında. |
| Okuma | 29 hikâye · 3939 / 3939 | 31 hikâye · 4199 / 4199 | Seviye, süre ve okunmadı filtresi. Hikâyeden çıkınca aynı karta dön. |
| Dil bilgisi | 50 ders · 4652 / 4625 | 58 ders · 5312 / 5279 | Karma ve hata tekrarı korunsun. Dersleri seviye ve konuya göre ara. |

- **Tekrar** — `src/main.tsx`, `src/data/decks.ts`. Bir 390 px koşusunda ilk 250 ms sonunda 17 İngilizce deste vardı, yeniden yüklenip 800 ms beklendiğinde dört koşulda da 22 görüldü. Bu süreler yükleme garantisi değildir. Son paket gelene kadar yükleniyor durumu gösterin. Liste büyürken görünen ilk desteyi yerinde tutun.
- **Pratik** — `src/modules/practice/DrawingBoard.tsx`. 245 Kanji, N5’ten N1’e **80 + 60 + 40 + 35 + 30**. Hiragana ve Katakana ile yedi seçim alanı oluşuyor. Kanji içinde beş seviye var. Karakter seçici zaten doğrudan atlıyor. En uzun yerel seçim listesi 80 öğe. Okunuş veya Türkçe anlamla çevrimdışı arama, son beş karakter ve “tekrar et” işaretli karakterlere geçiş ekleyin.
- **Okuma** — `src/modules/reading/Reading.tsx`, `src/main.tsx`. Okuma alt menüde doğrudan görünmüyor. Yol sonundaki kısayola ulaşmak pahalı. Pratik’te kalıcı bir giriş ve okuyucuda “Son cümle / Sorular” geçişi sağlayın. Liste süzgeci kaydırırken 44–48 px’e daralsın ve yalnızca listede sabit kalsın.

## Görsel Konfor, Okunabilirlik ve Mobil His

### P1 · Japonca okuma ritmi

`src/modules/reading/reading.css` ve `src/modules/reading/Reading.tsx` içindeki `TokenText`.

| Ölçüm | 360×740 | 390×844 |
|---|---:|---:|
| Ana metin / satır yüksekliği | 18 / 28,8 px | 19,5 / 31,2 px |
| Furigana | 10,8 px | 11,7 px |
| Romaji / satır yüksekliği | 10,62 / 12,744 px | 11,505 / 13,806 px |
| N3 picnic ilk cümle bloğu | 136 px | 148 px |
| N2 library ilk cümle bloğu | 107 px | 117 px |
| N1 roof-garden ilk cümle bloğu | 198 px | 216 px |

N1’de ilk sözcük grubu y=584’te başlıyor. 360’ta menüye kadar yalnızca 87 px kalıyor. Ekran görüntülerinde ず tek başına satıra düştü. Hem N1 hem C1’de cümle sonundaki nokta ayrı satırın solunda kaldı. Uzun, ortalanmış, noktalı alt çizgili gruplar bakışın yeni satıra dönmesini zorlaştırıyor.

1. Noktalamayı son sözcükle birlikte sarın. Seçilebilir grupları metin akışına ve başlangıç kenarına hizalayın. Alt çizgiyi yalnızca seçili ifadede güçlendirin.
2. N3–N1 için Furigana açık, Romaji isteğe bağlı bir okuma görünümü sunun. Kullanıcının mevcut seçimini koruyun. Furigana için 12 px alt sınırı deneyin ve uzun okumaları daha kısa anlam gruplarına ayırın.
3. Başlık, dil seçimi ve genel ses ayarlarını okuyucuya geçince daraltın. “Dinle” ve “Çeviriyi göster” aynı satıra sığdığı sürece birlikte kalsın. Son okunan cümleye ince bir işaret koyun.

### P2 · Kontrast ve hareket

`src/style.css` renk değişkenlerinden yüzey üzerindeki göreli parlaklık oranları hesaplandı. Bunlar belirtilen düz renk çiftlerine aittir.

| Yüzey üzerindeki renk | Koyu · #161d2b | Açık · #ffffff |
|---|---:|---:|
| Ana yazı | 15,90∶1 | 15,94∶1 |
| İkincil yazı ve Furigana | 7,37∶1 | 5,93∶1 |
| Vurgu | 10,74∶1 | 5,63∶1 |
| Kenarlık | **1,27∶1** | **1,29∶1** |

Ana metin rahat ayrışıyor. Küçük okunuşlarda asıl sorun boyut ve üst üste gelen satır katmanları. Alana dokunulabildiğini yalnızca kenarlık anlatıyorsa 1,27–1,29 oranı zayıf. Özellikle cevap kutusu ve boş cümle alanında daha belirgin sınır, odakta görünür halka kullanın. Başarı ve hatada yazılı geri bildirimi koruyun.

Kart yüzü geçişi 320 ms, dil bilgisi girişi 180 ms. Azaltılmış hareketle kart süresi dört koşulda da 0 ms oldu. Dört paralel tarayıcıda kart dönüşü başına 28 animasyon karesi zaman damgası alındı. En uzun ardışık aralık koyu temada 75 / 16,7 ms, açıkta 8,6 / 8,5 ms. Tek örnek ve ortak işlemci yükü nedeniyle bunu tema kaynaklı takılma olarak yorumlamıyorum. Fiziksel cihazda ardışık 20 kartla yeniden ölçün. Yeni animasyon eklemeden önce 312 px’lik soru sıçramasını giderin. Statik uzun listelerde tamamlanan üniteye kısa bir onay ve kalan adım sayısı daha yararlı.

## Öncelikli Aksiyon Planı (En Yüksek Etki → En Düşük Efor)

P0 sık yinelenen bir eylemi ekrandan çıkarıyor. P1 el değiştirmeye, bağlam kaybına veya uzun aramaya yol açıyor. P2 konfor ve görsel tutarlılıkla ilgili. Eforlar göreli tasarım ve geliştirme tahminleridir. Aşağıdaki beş öneri mevcut yerel paketlerle ve cihazdaki kayıtlarla çalışabilir.

| Sıra | Çevrimdışı iyileştirme | Etki / efor | Kabul ölçütü |
|---|---|---|---|
| 1 · P0 | **Sabit yanıt alanı.** Kartta puanlar, cümle kurmada Temizle ve Kontrol Et aynı alt bölgede kalsın. Puanı geri almayı kısa süre sunun. | Çok yüksek / orta | N2 他方 ve N1 更迭 dahil her iki yüzde, ayrıca 38 ileri soruda eylemler kaydırmadan görünür. Son içerik satırı erişilebilir. |
| 2 · P0 | **Klavye için odak görünümü.** Başlığı daraltın, soru ve girişi klavyenin üstünde birlikte tutun. | Çok yüksek / orta | 444 ve 506 px yükseklikte 10 düzeyin tamamında giriş ve Kontrol Et eksiksiz görünür. Japonca aday onayı turu göndermiyor. |
| 3 · P0 | **Tek elle çizim görünümü.** Seçicileri katlayın, çizim sırasında tuval ile Geri Al, Temizle ve Oldu’yu aynı ekranda tutun. | Yüksek / düşük–orta | N1 裁 için tuvalin tamamı görünür. Araçların altı y≤659 / 763. Yan boşluklar korunur, çizimden çıkmadan karakter değiştirilebilir. |
| 4 · P1 | **15 dakikalık devam oturumu.** Son ünite, son cümle ve zorlanılan karakterlere tek dokunuşla dönün. Liste başlıklarına seviye ve yerel arama ekleyin. | Yüksek / orta | Uçak modunda uygulamayı yeniden açınca son çalışmaya bir dokunuşla dönülür. N5 son ünitesine veya N1 listesindeki son karaktere uzun kaydırma olmadan gidilir. |
| 5 · P1 | **Okuma ve dinleme için sade görünüm.** Okunuş tercihini düzeye göre saklayın, oynatma düğmesini sabit tutun, cümleyi yerinde vurgulayın. | Yüksek / orta | N1’de tek başına noktalama satırı kalmaz. C1’de Dinle alt yarıda kalır. Yanıt sonrası açıklama ve Sonraki Soru birlikte görünür. Ses paketi yoksa mevcut sessiz alternatife erişilir. |

**Sürüm öncesi son kontrol** — Aynı iki boyut ve temada kartı çevirip puanlayın, doğru ve yanlış yanıt verin, çizgi çekip silin, hikâyeden sözcük kaydedip geri dönün. Her durumda düğmenin yalnız konumunu değil, merkezinin ve dört köşesinin doğru hedefe dokunduğunu da doğrulayın. Ardından kurulu Android PWA’da gerçek Gboard, Japonca aday satırı, hareketle geri, büyük yazı ve ağsız yeniden açılışla kontrol edin. Bu denetimde uygulama kodu değiştirilmedi.
