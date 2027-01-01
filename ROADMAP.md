# MetroLingo yol haritası

## 1. Aşama — Kartlar

İki dilde altı deste, 212 kart ve SM-2 tekrar sistemi hazır. Günlük hedef ve seri her dil için ayrı hesaplanır. Tekrar seçimi kartı bir dakika sonra yeniden sıraya alır. Turlar önce zamanı gelen kartları, sonra yeni kartları ve gerekirse en yakın tarihte çalışılacak kartları kullanır.

## 2. Aşama — Dil bilgisi ve cümle kurma

- `src/modules/grammar` ve `/grammar` için kısa Türkçe konu anlatımları hazırla.
- İngilizcede temel zamanları, Japoncada は, が ve を kullanımını örneklerle öğret.
- Sözcükleri dokunarak sıralama, geri alma ve kabul edilen alternatif cevapları yerel JSON paketleriyle destekle.

## 3. Aşama — Dokunarak çeviri ve kısa hikâyeler

- `src/modules/reading` ve `/reading` altında seviyeye göre kısa metinler sun.
- Önceden işaretlenmiş sözcük ve ifadelerin Türkçe karşılığını dokununca göster. Japonca okuma ayarlarını kullan.
- Okuma konumunu kaydet ve seçili sözcükleri tekrar sırasına ekle.

## 4. Aşama — Japonca yazma ve çevrimdışı seslendirme

- `src/modules/writing` ve `/writing` içinde Canvas ve Pointer Events ile kana çizimi, çizgi sırası, geri alma ve temizleme sağla.
- `src/modules/listening` ve `/listening` için Web Speech API ile yalnızca cihazdaki yerel sesleri kullan. Uygun ses yoksa seslendirmeyi kapat ve Türkçe açıklama göster.
- Android cihazda uçak modunda iki dilin de yerel seslerini ve çizim gecikmesini kontrol et.

## Her aşamada

`src/modules/routes.ts` içindeki ilgili yolu etkinleştir. Yeni içerikleri Workbox önbelleğine al. IndexedDB ve JSON yedekleri için sürüm geçişi yaz. Eski bir yedeği geri yükleme ve uçak modunda soğuk başlatma testlerini tekrarla.
