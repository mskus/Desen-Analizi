export interface WikiArticle {
  id: string;
  category: string;
  title: string;
  summary: string;
  readMinutes: number;
  sections: {
    heading: string;
    body: string;
    bullets?: string[];
    tip?: string;
  }[];
}

export const WIKI_ARTICLES: WikiArticle[] = [
  {
    id: 'hizli-baslangic',
    category: 'Başlangıç',
    title: 'Hızlı Başlangıç ve 15 Dakikalık Etkileşimli Demo',
    summary: 'WARPKNITT CAD arayüzüne giriş, 15 dakikalık demo kapsamı ve ilk çözgülü örme deseninin incelenmesi.',
    readMinutes: 3,
    sections: [
      {
        heading: 'Platforma Giriş Seçenekleri',
        body: 'WARPKNITT CAD kurumsal çalışma alanına üç şekilde erişebilirsiniz: Google hesabınızla tek tıkla giriş, e-posta ve güçlü parola ile üye girişi veya hesap oluşturmadan 15 dakikalık canlı demo oturumu.',
        bullets: [
          '15 dakikalık demo oturumu sunucu saatine bağlı olarak başlar; tüm 2D/3D GPU simülasyon ve planlayıcı ekranlarını gerçek örnek desenlerle test etmenizi sağlar.',
          'Demo modunda kurumun kayıtlı bulut desenleri ve makine ayarları koruma altındadır (yazma ve silme kapalıdır).',
          'Ücretli paketiniz yönetici tarafından onaylandığında veya kart ödemesi tamamlandığında tüm bulut kaydetme ve dışa aktarım özellikleri anında açılır.',
        ],
      },
      {
        heading: 'Üst Çubuk ve Hızlı Desen Geçişi',
        body: 'Çalışma alanı üst çubuğundan aktif deseni değiştirebilir, kumaş enini (cm) anlık güncelleyebilir ve Simülasyon, Editör, Kütüphane, Makine, Analiz ile Tablo sekmeleri arasında veri kaybetmeden geçiş yapabilirsiniz.',
      },
    ],
  },
  {
    id: 'gpu-2d-simulasyon',
    category: 'GPU & 3D Motor',
    title: 'GPU Hızlandırmalı 2D Simülasyon (WebGL2)',
    summary: 'Yüksek tekrarlı (Repeat X/Y) ve yoğun taraklı desenlerde ekran kartı üzerinden 60 FPS akıcı çizim.',
    readMinutes: 4,
    sections: [
      {
        heading: 'CPU 2D ve GPU WebGL2 Modları Arasında Geçiş',
        body: 'Simülasyon ekranının üst görünüm seçicisinden standart 2D çizim ile GPU WebGL2 hızlandırmalı mod arasında tek tıkla geçiş yapabilirsiniz. GPU modu tüm iplik yollarını doğrudan ekran kartı tamponlarına (instanced geometry) aktarır.',
        bullets: [
          '4×4 ve üzeri yüksek tekrar (repeat) ayarlarında yakınlaştırma ve sürükleme gecikmesiz çalışır.',
          'Tarak renkleri, saydamlık (opacity), iplik kalınlığı (dtex) ve katman sırası (zIndex) GPU sahnesinde birebir korunur.',
          'PNG veya teknik rapor dışa aktarımı gerektiğinde CPU yüksek çözünürlüklü çıktı motoru kesintisiz devreye girer.',
        ],
        tip: 'Donanım ivmelendirmesi kapalı cihazlarda sistem yazılımsal WebGL ortamını otomatik algılar ve piksel ölçeğini optimize ederek donmayı engeller.',
      },
    ],
  },
  {
    id: '3d-kumas-ilmek',
    category: 'GPU & 3D Motor',
    title: '3D Kumaş ve İlmek Görünümü',
    summary: 'Gerçek dtex kalınlıkları, z-ekseni katman sırası ve üç noktalı stüdyo aydınlatmasıyla 360° kumaş inceleme.',
    readMinutes: 5,
    sections: [
      {
        heading: 'Fiziksel Lif Geometrisi ve Katmanlama',
        body: '3D Kumaş görünümü, aktif desendeki her aktif tarağı (GB1–GB6) kendi tahar dizilimi, atlama (skip) bilgisi ve iplik numarasına (dtex) göre üç boyutlu boru liflere dönüştürür.',
        bullets: [
          'Sol tık sürükle (veya tek parmak): Kumaşı 360° döndürün.',
          'Tekerlek (veya iki parmak): Mikro ilmek yapısına kadar yakınlaştırın.',
          'Sağ tık sürükle: Kumaş düzleminde yatay/dikey kaydırın.',
          'Kamera Önayarları: Ön Yüz, Arka Yüz, İzometrik, Yan Kesit ve Yakın İlmek açıları arasında tek tıkla geçiş yapın.',
        ],
      },
      {
        heading: 'Tarak İzolasyonu ve Zemin Kontrastı',
        body: 'Sağ kontrol panelinden yalnızca tek bir tarağı (örneğin GB2 zemin veya GB5 desen ipliği) açık bırakarak ilmek bağlantılarını inceleyebilir, ışık açısını ve koyu/açık gözenek zeminini değiştirebilirsiniz.',
      },
    ],
  },
  {
    id: '3d-tarak-kinematik',
    category: 'GPU & 3D Motor',
    title: '3D Tarak (GB1–GB6) ve İğne Hareket Animasyonu',
    summary: 'Çözgülü örme makinesindeki 6 tarak rayı ve iğne yatağının gerçek PatternRow verisiyle kinematik simülasyonu.',
    readMinutes: 5,
    sections: [
      {
        heading: 'Yanal Kayma (Shogging) ve Salınım (Swinging)',
        body: '3D Tarak Kinematik ekranı, desendeki her kurs adımını (1–4) okuyarak GB1–GB6 tarak raylarının iğne aralarından geçişini ve yanal kayma mesafesini gerçek zamanlı canlandırır.',
        bullets: [
          'Oynat / Duraklat ve Hız Kaydırıcısı (0.25x – 3x) ile makine çevrimini yavaş çekimde inceleyin.',
          'Kurs Çubuğu (Scrubber) üzerinden herhangi bir kursa doğrudan atlayın.',
          'Aynı adımda çakışma veya aşırı atlama tespit edilen taraklar sahnede kırmızı uyarı rengiyle vurgulanır.',
        ],
        tip: 'Yeni bir desen makineye yüklenmeden önce 3D Kinematik görünümünde 0.5x hızda tarak salınımını kontrol etmek iğne kırılma riskini belirgin biçimde azaltır.',
      },
    ],
  },
  {
    id: 'hedef-tel-taar-planlayici',
    category: 'Desen Mühendisliği',
    title: 'Hedef Tel & Taar Planlayıcı ve Oranı Koru Algoritması',
    summary: 'Farklı iğne ve fayn değerlerine desen uyarlarken tarak dizim oranlarını koruma ve çakışmayı önleme.',
    readMinutes: 4,
    sections: [
      {
        heading: 'Oranı Koru Önceliği',
        body: 'Bir deseni farklı toplam iğne sayısına sahip bir makineye uyarlarken yalnızca tel sayısını ölçeklemek desenin geometrik formunu bozabilir. Oranı Koru modu, aktif taraklar arasındaki tahar oranını ve blok genişliklerini birinci öncelik olarak korur.',
        bullets: [
          'Atlama (skip) kaynaklı alt kurs çakışmaları planlayıcı tarafından kontrol edilerek tarakların üst üste binmesi engellenir.',
          'Uygulanan plan anında hem 2D hem de 3D görünümlerde doğrulanabilir.',
        ],
      },
    ],
  },
  {
    id: 'makine-igne-hesabi',
    category: 'Makine & Üretim',
    title: 'Makine Profili, Toplam İğne ve Rack Tansiyon Tablosu',
    summary: 'Kesin toplam makine iğnesi tanımlama, makine profili kaydetme ve üretime hazır PDF/CSV çıktısı alma.',
    readMinutes: 4,
    sections: [
      {
        heading: 'Kesin Toplam İğne Tanımlama',
        body: 'Makine sekmesinde standart En × Fayn hesabının yanı sıra fabrikanızdaki makinenin kesin toplam iğne sayısını manuel girebilir ve bu makine profilini buluta kaydedebilirsiniz.',
        bullets: [
          'Kayıtlı makine profilleri tüm yetkili cihazlarda otomatik senkronize edilir.',
          'Tablo sekmesindeki hareket notasyonları ve rack tansiyon satırları doğrudan PDF veya CSV olarak dışa aktarılabilir.',
        ],
      },
    ],
  },
  {
    id: 'guvenlik-yetkilendirme-gmail',
    category: 'Hesap & Yönetim',
    title: 'Güvenli Hesap Açma, Rol Matrisi ve Gmail Entegrasyonu',
    summary: 'Google/E-posta kimlik doğrulaması, modül bazlı yetkilendirme ve yönetici Gmail bildirim altyapısı.',
    readMinutes: 4,
    sections: [
      {
        heading: 'Rol ve Modül Yetkilendirme Modeli',
        body: 'Eski paylaşımlı sabit şifre yerine her kullanıcı kendi Google veya E-posta/Parola hesabıyla giriş yapar. Yöneticiler Admin Konsolundan her kullanıcı için rol ve modül yetkilerini ayrı ayrı belirler.',
        bullets: [
          'Süper Yönetici & Yönetici: Kullanıcı/rol yönetimi, ödeme onayları, Gmail iletişim merkezi ve tüm güvenlik logları.',
          'Pro Tasarımcı: Tüm 3D GPU modları, sınırsız desen/makine kaydı ve PDF/CSV dışa aktarım.',
          'Atölye Üyesi: 2D GPU simülasyon, editör ve belirlenen makine/desen yetkileri.',
          'İzleyici: Salt okunur desen inceleme (değiştirme ve silme kapalı).',
        ],
      },
      {
        heading: 'Gmail Bildirim Altyapısı',
        body: 'Yönetici, Admin Konsolunda Gmail hesabını bağlayarak yeni hesap davetlerini, üyelik aktivasyonlarını ve güvenlik bildirimlerini doğrudan kurumsal Gmail hesabı üzerinden gönderebilir. Erişim belirteci tarayıcı diski veya çerezlere asla yazılmaz, yalnızca oturum belleğinde tutulur ve her gönderim öncesi açık onay istenir.',
      },
    ],
  },
  {
    id: 'sss',
    category: 'SSS',
    title: 'Sıkça Sorulan Sorular',
    summary: 'Ekran kartı gereksinimleri, ödeme onay süresi ve mevcut desen verilerinin korunması hakkında yanıtlar.',
    readMinutes: 3,
    sections: [
      {
        heading: 'Ekran kartım harici değilse (dahili GPU) 3D modları çalışır mı?',
        body: 'Evet. WebGL2 destekleyen tüm modern masaüstü ve mobil tarayıcılar (Chrome, Edge, Safari, Firefox) dahili ekran kartlarıyla da 3D Kumaş ve 3D Tarak animasyonunu çalıştırır. Sistem donanım gücüne göre gölge ve çözünürlüğü otomatik ayarlar.',
      },
      {
        heading: 'Havale / EFT sonrası hesabım ne kadar sürede açılır?',
        body: 'Fiyatlandırma sayfasından talebinizi gönderdiğinizde yönetici paneline anında düşer. Yönetici tek tıkla onayladığında hesabınız beklemeden açılır ve aktivasyon e-postası adresinize iletilir.',
      },
      {
        heading: 'Üyelik sistemine geçişte mevcut kayıtlı desenlerim silinir mi?',
        body: 'Hayır. Daha önce kaydettiğiniz tüm desenler, makine profilleri, ayarlar ve geçmiş erişim logları veritabanında eksiksiz korunur.',
      },
    ],
  },
];
