# MetroLingo mobil kalite raporu

**Yayın kararı — Önce ilerleme kaybını giderin.** İkinci sekmede tema değiştirmek, ilk sekmede tamamlanan kartı silebiliyor. Çevrimdışı kullanımda ise tek bir eksik içerik paketi bütün uygulamayı durdurabiliyor. Normal kurulumda önbellek tam ve çevrimdışı çalışma başarılı.

## Kapsam ve kanıt

- `npm run build` başarılı. Vite üretim önizlemesinde `tests/app.spec.ts`, `grammar.spec.ts`, `reading.spec.ts` ve `phase4.spec.ts` içindeki **13 test de geçti**. Aşağıdaki ek senaryolarda yeni hatalar bulundu.
- Playwright ile Chrome’da Pixel 5 Android profili, dokunmatik giriş, Türkçe yerel ayar ve **390 × 844 CSS piksel** kullandım. Her birleşimde ilk kurulumdan sonra ağı kapattım, sayfayı yeniledim ve 16 ekran durumunu ölçüp görüntüledim. Toplam 64 görüntü aldım. Test verileri ayrı tarayıcı profillerinde oluşturuldu.

| Ekran ve kontrol | İngilizce koyu | İngilizce açık | Japonca koyu | Japonca açık |
|---|---|---|---|---|
| Ana Sayfa, Desteler, kartın iki yüzü | Açıldı | Açıldı | Açıldı | Açıldı |
| Dil Bilgisi listesi ve ilk ders | Açıldı | Açıldı | Başlatmak için kaydırma | Başlatmak için kaydırma |
| Okuma listesi, ilk hikâye, sözcük penceresi | Dar hedefler | Dar hedefler | Dar hedefler | Dar hedefler |
| Alıştırma → Çizim | Japonca tahta | Japonca tahta | Tahta kısmen görünür | Tahta kısmen görünür |
| Dinleme başlangıcı, soru ve yanıt | Açıldı | Açıldı | Devam düğmesi örtülü | Devam düğmesi örtülü |
| İlerleme, Ayarlar ve yedekleme alanı | Açıldı | Açıldı | Açıldı | Açıldı |

“Açıldı” ekranın çalıştığını gösterir. Her dersin her adımı dört kez oynanmadı. Veri incelemesi 212 temel kart, 25 kanji, 24 ders, 96 alıştırma, 16 hikâye, 500 sözcük veya ifade kaydı ve 48 anlama sorusunu kapsadı. Fiziksel telefonda, hareket hâlindeki metroda veya gerçek Android ses paketleriyle deneme yapılmadı. Dinleme akışlarında tarayıcının konuşma arayüzü taklit edildi. Tek elle kullanım değerlendirmesi erişim mesafesine, dokunma sayısına ve ekran ölçümlerine dayanıyor.

## Kritik Hatalar (Mutlaka Düzeltilmeli)

### P0 · İki açık sekme arasında ilerleme sessizce siliniyor

**Canlı test.** Aynı profilde A ve B sekmelerini aç. A’da tura başla, cevabı göster, “İyi”yi seç ve İlerleme’ye git. Sayaç 1/10. B’de yalnızca temayı değiştirip B’yi yenile. Sayaç **0/10** oluyor. Kullanıcıya uyarı sorulmuyor.

`src/main.tsx` içindeki `change` ve `rate` bellekteki bütün durumu gönderiyor. `src/db/storage.ts` içindeki `save` tek bir `learning/state` kaydını değiştiriyor. `busy` yalnızca aynı pencereyi koruyor. Başka bir sekme, geri yüklenen yedeğin üzerine de eski durumunu yazabilir.

**Düzeltme ve kabul testi.** Tek bir IndexedDB okuma-yazma işlemi içinde son kayda yalnızca ilgili değişikliği uygula. Yedek yüklemelerinde sürüm çakışmasını ayrıca denetle. Sekmeleri güncelle. Her iki sekme yeniden açıldığında yeni tema, kartın tekrar tarihi ve 1/10 birlikte korunmalı.

### P1 · Bir Japonca dosyası eksikse İngilizce de çevrimdışı açılamıyor

**Kontrollü arıza testi.** Hazır bildirimi geldikten sonra ağı kapattım. Yalnızca test profilinin Cache Storage alanından `assets/kanji_writing-Cx-zLV3k.json` kaydını kaldırıp İngilizce ana sayfayı açtım. Ekranda tek bir düğme kaldı. “İçerik açılamadı. Tarayıcı depolamasını kontrol edip tekrar dene.” Bağlantı gelmeden yeniden denemek eksik paketi getiremiyor. Bu durumda Ayarlar ve yedek indirme de erişilemez. Kalıcı ilerlemenin silindiğine dair bulgu yok.

`src/main.tsx` başlangıçtaki `Promise.all` ile tüm dilleri ve modülleri bekliyor. `src/data/index.ts` içindeki `loadWriting` de bu zincirde. Sağlam modülleri ve yedeklemeyi aç, eksik paketi adıyla bildir, bağlantı gelince onar. Kabul testinde Japonca çizim eksikken İngilizce turu ve JSON indirme çalışmalı.

### P1 · Dinleme motoru yanıt vermezse dört seçenek de kilitli kalıyor

**Benzetim.** Yerel ses listede göründü, ancak motor ne bitiş ne hata olayı gönderdi. “Dinle”den 5 saniye sonra 4/4 seçenek hâlâ kapalıydı. Ekranda bekleme veya hata açıklaması yoktu. Yeniden dinlenebiliyor ve sekmeden çıkılabiliyor. Motor aynı durumda kaldığı sürece soruyu geçmek mümkün değil.

`src/engine/tts.ts` → `speakOffline` ve `src/modules/practice/Listening.tsx` → `play` yalnızca başarılı bitişte `heard` değerini açıyor. Metnin uzunluğuna uygun bir bekleme sınırı, durdurma, tekrar deneme ve puansız geçiş ekle. Geç gelen olay eski soruyu etkilememeli.

**Ses hiç yoksa** uyarı çıkıyor ve başlangıç kilitleniyor. Ses listesi yenilenince başlayabildim. Sessiz mod ve ağ seslerini eleme testleri geçti. `src/modules/practice/Audio.tsx` içindeki “Ayarlar” yönlendirmesini doğrudan ilgili panele bağlamak yararlı olur.

### P1 · Okumada aynı sözcüğün ikinci anlamı kaydedilemiyor

**Canlı test.** `src/data/en/stories.json` → `en/subway`, 4. cümledeki **by the door** içinden “by → yanında” kaydet. `en/coffee`, 6. cümlede **by card** içindeki “by → -la/-le” kartını aç. Daha önce kaydedilmediği hâlde “Kaydedildi” yazıyor ve düğme kapalı.

`src/modules/reading/model.ts` → `vocabularyId` yalnızca dil, yazım ve okunuşu ayırıyor. `Reading.tsx` → `WordSheet` bu anahtarla ikinci kaydı engelliyor. Aynı sorun “her” sözcüğünün “ona” ve “onun” anlamlarında da mümkün. Sabit anlam kimliği veya tek kartta birden fazla bağlam kullan. Eski kartları ve tekrar tarihlerini koru. Aynı örnek iki kez eklenmemeli, iki farklı anlam da çalışılabilmeli.

### P2 · Yedek doğrulaması imkânsız dinleme sonuçlarını kabul ediyor

**Canlı test.** Bozuk JSON ve sürüm 5 reddedildi. Geçerli v4 yedeğinde yalnızca `listening.en` alanını `{"completed":1,"answered":1,"correct":1}` yaptım. Onaydan sonra “Yedek geri yüklendi” mesajı çıktı. `Listening.tsx` her tamamlanan turda tam 5 yanıt kaydediyor. `src/db/storage.ts` → `validatePractice` bu ilişkiyi kontrol etmiyor. v4 için tur sayısıyla yanıt sayısını karşılaştır. Hatalı dosyada hangi alanın tutarsız olduğunu söyle ve önceki kaydı koru.

### Sağlam çıkan kontroller ve kalan sınırlar

- **Geçişler.** Mevcut testlerde v1 ve v2 IndexedDB geçişleri ile v1–v4 yedek yüklemeleri başarılı. Ek v3 veritabanı testinde v4’e geçince `en/subway` puanı 2 ve geçmişteki iki kart etkinliği korundu. `phaseFour` eski etkinliği kart geçmişinden türetiyor. Tarihi tutulmamış eski okuma ve dil bilgisi çalışmalarının günü geri getirilemiyor.
- **Workbox.** `vite.config.ts` ve üretilen `dist/sw.js` incelendi. 22 manifest satırı, 19 benzersiz adres ve test tarayıcısının önbelleğinde 19 kayıt var. İki ikon ve web manifesti ikişer kez listelenmiş. 11 JSON paketi, JS, CSS, HTML, SVG ve uygulama ikonları mevcut. Eksik dağıtım dosyası saptanmadı. Android sesleri ayrıca kuruluyor.
- **Yinelenen kartlar.** Temel destelerin her birinde ön yüzler benzersiz. Okuma ve hazır kartlar farklı kimlikler kullanıyor. Büyük/küçük harf farkı çıkarıldığında 5 İngilizce ve 17 Japonca hazır kartın yazımı hikâyelerde de geçiyor. Örneğin `travel/station` ve okumadan kaydedilen “station” ayrı tekrar takvimleri edinebilir. Eşleşme her zaman aynı anlam demek değil. Kullanıcıya mevcut karta örnek ekleme seçeneği sunulmalı.

## Arayüz, Mobil Akıcılık ve Görsel İyileştirmeler

| Öncelik | Gözlem | Uygulanabilir değişiklik |
|---|---|---|
| P1 | **Çizim.** İlk açılışta 321 px yüksekliğindeki tahta yaklaşık y=594–915 arasında. Sabit menü y=775’te başlıyor. Tahtanın yaklaşık 140 px’i görünmüyor. Tahtadan yukarı sürükleme sayfayı 0 px, sol kenardan aynı hareket 120 px kaydırdı. İlk hareket çizgi bıraktı. | `src/modules/practice/DrawingBoard.tsx` ve `practice.css` içinde çizim sırasında başlığı ve seçenekleri daralt. Tahtayı araçlarıyla görünür alana getir. Çizerken sayfanın sabit kalmasını koru. |
| P1 | **Dinleme.** Japoncada iki yardım açıkken ilk yanıttan sonra “Sonraki Soru”nun yalnızca üst kenarı göründü. İçerik 981 px’e uzadı. Her iki temada da kaydırmak gerekti. | `Listening.tsx` ve `practice.css` içinde yanıtı ve devam düğmesini birlikte görünür alana kaydır. Uzun cümle ve son sorudaki “Sonucu Gör” ile de dene. |
| P1 | **Dil seçimi.** İngilizce seçiliyken Alıştırma doğrudan Japonca çizimi açıyor. “Oldu” ile işaretlenen çizim Japoncaya yazılıyor. | `Practice.tsx` içindeki başlangıç seçimini dile bağla. İngilizcede Dinleme’yi aç. Çizim için “Japonca çizime geç” de. |
| P1 | **Aynı ekranda iki seri.** Sadece çizim kaydettikten sonra üstte “0 gün”, İlerleme’de “1 gün” gördüm. | `src/main.tsx` seçili dilin kart geçmişini, `src/modules/stats/Stats.tsx` tüm etkinlikleri sayıyor. İki alanda aynı tanımı kullan veya “İngilizce kart serisi” ve “Tüm çalışmalar” diye ayır. |
| P2 | **44 px altındaki hedefler.** Tema, oturum kapatma ve çizim okları 41×41, dil düğmeleri yaklaşık 169×43. İlk hikâyelerde üstteki üç kontrol dışında İngilizcede 16, Japoncada 19 dar düğme var. “the” 36×44, “Mia” 40×44. | `src/style.css` ve `src/modules/reading/reading.css` içinde kontrol kutularını en az 44×44 yap. Kısa sözcüklerin dokunma alanlarını çakıştırma. Japonca satır sonlarını yeniden kontrol et. |
| P2 | **Alt menü.** Yedi hedef yaklaşık 56×68 px. Etiketler 11,31 px. Taşma yok, ancak “Ana Sayfa” ve “Dil Bilgisi” kenarlara çok yakın. Ayarlar sonunda yedek yükleme düğmesi ve durum mesajı menünün üstünde kaldı. | `src/style.css` → `nav button`. “Ana Sayfa” için “Ana”, “Dil Bilgisi” için “Dil bilgisi” gibi seçenekleri daha büyük yazıyla dene. Başarı ölçütü tek satırda rahat okunması. |
| P2 | **Geri dönüş.** Ayarlar’da yenileme Ana Sayfa’ya döndü. Desteler de aynı `/` yolunu kullanıyor. Dinleme’ye sekmeden geçince adres `/practice` olarak kalıyor. | `src/main.tsx` → `go`, `pageFromPath` ve `Practice.tsx`. Her görünümün yolunu sakla. Android geri hareketi önce açık ders veya hikâyeyi kapatsın. |

**Akıcılık.** 64 durumda belge genişliği 390 px kaldı. Ölçülen düğmelerde iç taşma veya örnek görüntülerde kesilmiş etiket görmedim. Chrome’un uzun görev gözlemcisinde 50 ms ve üzeri kayıt çıkmadı. Bu ölçüm düşük donanımda kare hızını garanti etmez. Kartta 250 ms, dil bilgisinde 180 ms animasyon zaten var. Öncelik, işlemden sonra yeni içeriğin nerede belirdiği olmalı. İlk Japonca dersinin yüksekliği 993 px, başlama düğmesi ilk ekranın altında.

## Türkçe Anlatım ve Örnek Kalitesi Sorunları

**En büyük öğretim sorunu, kullanıcının yanlışını açıklamak yerine doğru yapının adını tekrarlamak.** Aşağıdaki değişiklikler düzenleme önerisidir. Kaynak dosyalar değiştirilmedi.

| Kayıt | Sorun | Önerilen metin veya yaklaşım |
|---|---|---|
| `src/data/en/grammar.json` · `en/can-could/1` | “Özne fiile -s ekletmez.” Türkçesi yapay, kuralın nedeni belirsiz. | “She rides a bike deriz. Ama can gelince ride değişmez. She can ride a bike.” |
| Aynı dosya · `en/can-could/4` | “Beceri olumsuzluğu yapar” günlük dilde kullanılmıyor. | “Dans edemediğini söylemek için I can’t dance diyebilirsin. Can’t, cannot’ın kısa hâli.” |
| Aynı dosya · `en/prepositions/2` | “Masanın üst yüzeyinde olmayı on the table anlatır.” | “Telefon masanın üstünde, bu yüzden on the table diyoruz. By the table deseydik masanın yanında olurdu.” |
| Aynı dosya · `en/obligation` | “Mustn't yasaktır” ifadesi sözcüğün kendisi yasakmış gibi okunuyor. | “You mustn’t go in ‘İçeri giremezsin’ demek. You don’t have to go in ise ‘İçeri girmen gerekmiyor’ demek. İkincisinde karar senin.” |
| `src/data/jp/grammar.json` · `jp/desu/1` | “Şimdiki zamanda olumlu öğrenci cümlesi” doğal bir açıklama değil. | “学生 ‘öğrenci’ demek. ‘Öğrenciyim’ derken cümleyi kibarca bitirmek için です ekle. 私は学生です。” |
| Aynı dosya · `jp/existence/3` | “Canlı için います gelir” aynı dersin bitki örneğiyle çelişiyor. | “Kedi için います kullan. Ağaç da canlı ama Japoncada ağaçtan söz ederken あります deriz.” |
| Aynı dosya · `jp/te-imasu` | “読んでいます kitap okuyor” ifadesinde kitap bilgisi eklenmiş. | “読んでいます ‘okuyor’ demek. Ne okuduğunu da söyleyelim. 本を読んでいます。Kitap okuyor.” |
| `src/data/en/stories.json` · `en/subway`, 2. cümle | “at → saatte, -de/-da” tek başına kullanışsız. | “At seven, ‘saat yedide’ demek. Saati değiştirip at eight de diyebilirsin.” |
| Aynı dosya · `en/coffee`, 3. cümle | “The barista asks about milk” çeviride doğrudan süt isteyip istemediğini sormaya dönüşüyor. | Bu anlam hedefleniyorsa “The barista asks if Leo wants milk.” kullan. Sözcük kartlarıyla çeviriyi birlikte güncelle. |
| `src/data/jp/stories.json` · `jp/train`, 1. cümle | に için üç olası anlam sıralanıyor. を açıklaması evden çıkışı yeterince anlatmıyor. | “七時に ‘saat yedide’ demek. Burada に saati gösteriyor.” ve “家を出ます ‘evden çıkarım’ demek. を burada ayrıldığın yeri gösteriyor.” |
| `src/data/en/daily.json` · Thank you, Good morning ve `en/work.json` · meeting | “tenk yu”, “morninğ”, “miitinğ” yaklaşık yazımlarının sınırı belirtilmiyor. | “Yaklaşık okunuş” etiketi ekle. Thank you için “İlk sesi çıkarırken dilinin ucunu dişlerinin arasına hafifçe getir ve hava ver.” gibi kısa bir ipucu ver. |
| `src/data/jp/kanji_writing.json` · 上 | Örnek 上着, うわぎ okunuyor. Listelenen Kun okumaları arasında うわ yok. | Örneğin yanına “上 bu kelimede うわ okunur” notunu ekle veya listede bulunan okumayla başla. |
| `src/modules/practice/DrawingBoard.tsx` · değerlendirme | “Oldu olarak kaydedildi.” sistem günlüğü gibi. | “あ tamam. Sırada い var.” Tekrarda “あ için bir kez daha deneyelim.” |
| `src/modules/reading/Reading.tsx` · anlama testi | “Yanlış.” ardından bazen yalnızca olay tekrarlanıyor. | `en/subway` ilk soru için “Saati ikinci cümlede bulabilirsin. At seven, saat yedide demek.” Cümleye geri götüren bağlantı ekle. |

**Okuma yardımları.** Japonca hikâyelerde 219/219 parçada romaji var. Kanji içeren parçalarda okunuş varlığı testi geçti. Ancak `src/modules/flashcards/Session.tsx` yalnızca kart başlığına yardım ekliyor. `src/data/jp/n5.json` içindeki 私 kartının örneği 私は学生です。 için ayrı okunuş alanı yok. Romaji’yi kapatıp あ kartını çevirdiğimde “Kısa bir ‘a’ sesi” ipucu yine göründü. Yanıt yüzünde bu tercih bilinçliyse ayarın kapsamını açıkla. `hiragana.json` içindeki を için “wo” ile hikâyelerdeki “o” ayrımını “Klavyede wo yazılır, parçacık olarak o okunur” diye öğret.

**İçerik çeşitliliği.** 500 hikâye parçasının 114’ünde not yalnızca “İsim”. Önce çok anlamlı sözcükleri ve edatları bağlama göre açıkla. Her iki dilin 24’er boşluk doldurma sorusunda doğru şık sırası **A, B, B, C, C, D, D, A** dizisini üçer kez tekrarlıyor. `src/modules/grammar/Grammar.tsx` şıkları kayıt sırasıyla gösteriyor. Tur başına bir kez karıştır ve doğru seçeneğin kimliğini koru.

## Öğrenme Deneyimini Zıplatacak En İyi 5 Öneri

1. **Yarım kalan çalışmayı tek dokunuşla sürdür.** Ana sayfadaki “Tura Başla” zaten tek dokunuş. Yanına yalnızca gerektiğinde “Kaldığın yerden devam et · 4/10” koy. `src/main.tsx`, `Session.tsx` ve `Listening.tsx` içinde soru sırasını, yanıt durumunu ve konumu sakla. Yeniden açıldığında aynı kart iki kez puanlanmasın.
2. **Kartı gerçekten hatırlamayı ölç.** Japonca kana ön yüzünde varsayılan romaji cevabı veriyor. Önce karakteri göster, dokununca ipucu aç. `src/engine/srs.ts` gelecek tarihli kartları da kuyruğun sonunda tutuyor. Vadesi gelenler bitince erken tekrar isteğe bağlı olsun. İlk “Zor” yanıtında bile “Öğrenilen” artıyor. Başlangıç için “Çalışılan” daha dürüst.
3. **Yanlışları yolculuğun sonuna taşı.** “Tekrar” bir dakika sonrasına planlanıyor ama açık turun listesi değişmiyor. `Session.tsx` sonuç ekranında “Takıldığın 3 kartı yeniden dene” sun. Günlük hedefte aynı kartı kaç kez saydığını açıkça belirt.
4. **Alıştırmayı tek elle tamamlanabilir yap.** `Practice.tsx` içinde son kullanılan uygun etkinliği aç. Çizimde tam tahta, dinlemede yanıt ve devam düğmesi aynı ekrana sığsın. Beş soruluk turda devam düğmesini bulmak için ayrı kaydırma gerekmesin.
5. **İlerlemeyi bir sonraki çalışmaya bağla.** `Stats.tsx` içindeki sayılardan doğrudan çalışmaya geçiş ver. Örneğin “2 dil bilgisi hatanı tekrar et” düğmesi `Grammar.tsx` içindeki mevcut hata turunu açsın. İlk aşamada yeni bir puan sistemine gerek yok.

**Sonraki sürüm için çıkış ölçütü** iki sekme testinde kayıt kaybının sıfır olması, tek paket eksikliğinde sağlam içeriğin açılması, ses motoru sustuğunda puansız çıkış ve iki farklı “by” anlamının birlikte korunmasıdır. Bu dört senaryoyu mevcut Playwright paketine ekleyin.
