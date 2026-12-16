import { getAllShortcutGroups, ShortcutGroup } from './keyboardShortcuts';

export interface WikiArticle {
  id: string;
  category: string;
  title: string;
  summary: string;
  readMinutes: number;
  tags: string[];
  shortcutGroups?: ShortcutGroup[];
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
    category: 'Başlangıç & Hesap',
    title: 'Hızlı Başlangıç, Demo Kuralları ve Manuel Kayıt Mantığı',
    summary:
      'WARPKNITT tasarım stüdyosuna giriş seçenekleri, 15 dakikalık demo kapsamı ve çalışmalarınızı koruyan manuel kaydetme akışı.',
    readMinutes: 4,
    tags: ['demo', 'kayıt', 'başlangıç', '2 tarak', 'oturum'],
    sections: [
      {
        heading: 'Platforma Giriş ve 15 Dakikalık Demo Kapsamı',
        body: 'WARPKNITT hesabınıza Google ile tek tıkla veya yönetici tarafından tanımlanmış e-posta hesabınızla giriş yapabilirsiniz. Henüz lisanslı bir hesabınız yoksa, sistemimizi tezgah ayarlarıyla test edebilmeniz için 15 dakikalık etkileşimli demo oturumu sunulur.',
        bullets: [
          'Demo hesaplarda ve 15 dakikalık deneme oturumlarında aynı anda en fazla 2 tarak rayı (GB1 ve GB2) aktif edilebilir; 3. ve sonraki taraklar kilitlidir.',
          'Demo modunda mevcut örnek desenler ve makine hesaplamaları incelenebilir; kalıcı bulut desen kaydı ve üretim çıktı dışa aktarımları lisanslı paketlerde açılır.',
          'Ücretli paketiniz onaylandığında GB1–GB6 arası tüm 6 tarak kapasitesi, sürüm kontrollü özel desen arşivi ve PDF/CSV raporları otomatik olarak açılır.',
        ],
      },
      {
        heading: 'Neden Otomatik Kayıt Yoktur? (Güvenli Tasarım Belleği)',
        body: 'Tezgah başında veya desen odasında deneme yaparken yaptığınız geçici değişikliklerin mevcut onaylı deseninizin üzerine yanlışlıkla yazılmaması için sistemde iki katmanlı bellek mimarisi bulunur:',
        bullets: [
          'Oturum İçi Geçici Bellek: Simülasyon, Editör, Makine ve Analiz ekranları arasında geçiş yaptığınızda tüm seçimleriniz (tahar, tarak hareketi, dtex, kumaş eni) bellekte eksiksiz korunur.',
          'Açık Manuel Kayıt: Yalnızca üst çubuktaki "Kaydet" düğmesine veya Ctrl+S kısayoluna bastığınızda çalışma alanınız ve deseniniz kalıcı olarak hesabınıza yazılır.',
        ],
        tip: 'Üst çubukta "Kaydedilmemiş Değişiklik" uyarısını gördüğünüzde, yaptığınız son ayarların henüz buluta yazılmadığını bilirsiniz; güvenle test edip beğendiğinizde Kaydet butonunu kullanabilirsiniz.',
      },
    ],
  },
  {
    id: 'kumas-ve-ilmek-gorunumu',
    category: 'Simülasyon Modülleri',
    title: 'Kumaş Yüzeyi, Vektör Desen ve İlmek Yapısı İnceleme',
    summary:
      'Çözgülü örme kumaşın ön/arka yüz ilmek geometrisini, gözenek dokusunu, iplik kalınlığını (dtex) ve katman sırasını inceleme rehberi.',
    readMinutes: 5,
    tags: ['ilmek', 'kumaş', 'dtex', 'gözenek', 'overlap', 'underlap', 'tül', 'kadife'],
    sections: [
      {
        heading: 'Görünüm Modları ve Sol Kontrol Çubuğu',
        body: 'Simülasyon ekranının sol tarafındaki profesyonel mühendislik panelinden kumaşın farklı üretim görünümlerine geçiş yapabilirsiniz. Arka plan, seçili arayüz temanızla kusursuz bütünleşecek şekilde göz yormayan renklerle çalışır.',
        bullets: [
          'Kumaş Yüzeyi: İplik kalınlığı, gözenek boşluğu ve tekrar (Repeat X/Y) değerleriyle bitmiş kumaş dokusunu gerçek oranlarda gösterir.',
          'Vektör İlmek Görünümü: Yoğun tekrar sayılarında iplik yollarını, kapalı/açık ilmek dönüşlerini ve tarak geçişlerini keskin hatlarla izlemenizi sağlar.',
          'İlmek Topolojisi Görünümü: Kumaşı 360° döndürerek ön yüz ilmek başlarını (overlap) ve arka yüz yatay geçişlerini (underlap) katman katman ayırır.',
        ],
      },
      {
        heading: 'Tarak Seçimi ve Çift Tıklama İle Hızlı Gizleme',
        body: 'Simülasyon alt ve sol barlarındaki tarak seçicisi tek bir merkezde birleştirilmiştir. Hangi tarakların kumaş üzerindeki etkisini görmek istiyorsanız tek tıkla aktif tarağı değiştirebilir veya üstüne çift tıklayarak tarağı anında pasif konuma alabilirsiniz.',
        bullets: [
          'Pasif durumdaki taraklar sahneyi kalabalıklaştırmamak için tamamen gizlenir.',
          'Desen genişliği (Repeat X/Y), iplik renk paleti ve PNG / PDF çıktı indirme araçları her görünüm modunda doğrudan kullanılabilir.',
        ],
        tip: 'Kadife, döşemelik veya spacer sandviç kumaşlarda zemin tarağını (örneğin GB1) çift tıklayarak gizleyip yalnızca hav veya desen tarağının bağlantısını kontrol edebilirsiniz.',
      },
    ],
  },
  {
    id: 'tarak-ve-igne-kinematigi',
    category: 'Simülasyon Modülleri',
    title: 'Tarak Salınımı (GB1–GB6) ve İğne Hareket Analizi',
    summary:
      'Raşel ve triko makinelerinde tarak raylarının iğne aralarından geçişini, kancaya iplik yatırımını ve kurs kurs örme sürecini adım adım izleme.',
    readMinutes: 5,
    tags: ['tarak', 'kinematik', 'iğne', 'salınım', 'swing', 'shog', 'kurs'],
    sections: [
      {
        heading: 'Gerçek Desen Satırlarıyla (PatternRow) Tarak Hareketi',
        body: 'Tarak & İğne görünümü, aktif deseninizdeki her bir kurs satırını okuyarak GB1–GB6 tarak raylarının iğne yatağı önünde ve arkasındaki salınım (swing) ile yanal kayma (shogging) hareketlerini canlandırır.',
        bullets: [
          'Desen Genişliği Ayarı: Sağ üst veya kontrol panelinden kaç iğnelik ve kaç tekrarlık makine kesitini görmek istediğinizi anında ayarlayabilirsiniz.',
          'Tarak Yüksekliği Ayarı: Tarak raylarının iğne kancasına olan dikey mesafesini (yükseklik ofseti) kontrol ederek çok taraklı makinelerdeki kademeli yerleşimi doğrulayabilirsiniz.',
          'Kurs Adım Çubuğu (Scrubber): Makineyi durdurup belirli bir kurs numarasına atlayarak ilmek bağlama anını kare kare inceleyebilirsiniz.',
        ],
      },
      {
        heading: 'Çakışma ve Aşırı Yatırma (Over-Shog) Uyarıları',
        body: 'Makine emniyet sınırlarını aşan bir yanal kayma veya komşu tarak çakışması oluştuğunda ilgili tarak rayı sahnede uyarı rengiyle işaretlenir. Tezgah başında iğne kırmadan önce hatalı kurs satırını tespit etmenizi sağlar.',
      },
    ],
  },
  {
    id: 'zincir-editörü-cakisma',
    category: 'Desen Mühendisliği',
    title: 'Hareket Zinciri Editörü ve Shog Notasyonu Yazımı',
    summary:
      '0-1 / 1-2 / 2-3 gibi standart çözgülü örme zincir kodlarıyla yeni desen kurgulama, kopyalama ve otomatik simetri alma.',
    readMinutes: 5,
    tags: ['editör', 'zincir', 'notasyon', 'kapalı ilmek', 'açık ilmek', 'çakışma', 'desen'],
    sections: [
      {
        heading: 'Standart Zincir Notasyonu ve İğne Noktaları',
        body: 'Editör sekmesi, geleneksel nokta kağıdı (point paper) mantığını dijital mühendislik ortamına taşır. Her tarak için kurs satırlarına iğne boşluğu numaralarını yazabilir veya doğrudan noktalar üzerine tıklayarak iplik yolunu çizebilirsiniz.',
        bullets: [
          'Ön & Arka İğne Geçişi: Kancanın önünden (overlap) ve arkasından (underlap) yapılan yatırımlar kapalı veya açık ilmek oluşturur.',
          'Geri Al / Yinele (Undo / Redo): Deneme yaparken tüm adımları kaybetmeden geriye dönebilirsiniz.',
          'Canlı Önizleme Penceresi: Editörde bir rakamı veya noktayı değiştirdiğiniz anda bitmiş kumaş önizlemesi eş zamanlı yenilenir.',
        ],
      },
      {
        heading: 'Otomatik Emniyet & Sınır Kontrolü',
        body: 'Emniyet Sınırları penceresinden makinenizin izin verdiği maksimum iğne atlama (shog) mesafesini belirleyebilirsiniz. Editör bu sınırı aşan satırları anında bildirir.',
      },
    ],
  },
  {
    id: 'hedef-tel-taar-planlayici',
    category: 'Desen Mühendisliği',
    title: 'Hedef Tel & Taar Planlayıcı ve Eşit Tel Dağıtım Algoritması',
    summary:
      'Fabrikanızdaki çözgü leventindeki hedef tel sayısına göre tüm taraklar için tahar dizilimi hesaplama ve çakışmasız uyarlama.',
    readMinutes: 6,
    tags: ['tahar', 'taar', 'hedef tel', 'planlayıcı', 'levent', 'cağlık', 'oranı koru'],
    sections: [
      {
        heading: 'Hedef Tel Sayısı Nedir ve Nasıl Planlanır?',
        body: 'Üretimde elinizdeki çözgü leventinde belirli sayıda tel (örneğin 815 veya 1200 tel) bulunduğunda ya da farklı bir kumaş enine geçtiğinizde, her tarağa düşecek iplik sayısını makine toplam iğne sayısına göre dengeli dağıtmanız gerekir.',
        bullets: [
          'Eşit Tel Dağıtım Kuralı: Otomatik planlama çalıştırıldığında seçili tüm aktif taraklar aynı toplam tel sayısına sahip olacak şekilde dengelenir; böylece çözgü leventlerinde dengesiz sarım veya kenar farkı oluşmaz.',
          'Oranı Koru Modu: Desenin geometrik motif oranını ve dolu/boş tekrar karakterini birinci öncelik olarak korur.',
          'Alt Kurs Çakışma Önleyici: Atlama (skip) içeren taraklarda aynı iğne boşluğuna gereksiz yığılma olmasını kontrol ederek güvenli boşluk marjı (0 / 1 / 2) bırakır.',
        ],
        tip: 'Planlama sonucunu "Desene Uygula" dediğinizde hem tahar noktaları güncellenir hem de Analiz ekranındaki iplik sarfiyatı ve levent metrajları yeniden hesaplanır.',
      },
    ],
  },
  {
    id: 'makine-fayn-rack-tansiyon',
    category: 'Makine & Üretim',
    title: 'Makine Faynı, Kesin İğne Hesabı ve Rack Tansiyon Tabloları',
    summary:
      'E14–E36 makine faynı ayarlama, çalışma enine göre kesin toplam iğne sayısı tanımlama, gramaj analizi ve üretime hazır rapor çıktıları.',
    readMinutes: 5,
    tags: ['makine', 'fayn', 'E22', 'E28', 'iğne sayısı', 'rack', 'tansiyon', 'gramaj', 'PDF', 'CSV'],
    sections: [
      {
        heading: 'Fayn (Gauge) ve Kesin Toplam İğne Sayısı',
        body: 'Çözgülü örme makinelerinde fayn (E değeri) inç başına düşen iğne sayısını ifade eder (örneğin E22 = 25.4 mm’de 22 iğne). Makine sekmesinde çalışma eninizi (cm) ve fayn değerinizi seçtiğinizde sistem toplam iğne sayısını hesaplar; isterseniz makine üzerindeki gerçek toplam iğne sayısını doğrudan yazıp profil olarak kaydedebilirsiniz.',
        bullets: [
          'Kayıtlı Makine Profilleri: Fabrikadaki farklı en ve faynlardaki tezgahlarınızı bir kez kaydedip tüm desenlerinizde tek tıkla seçebilirsiniz.',
          'Rack & İplik Tüketim Hesabı: Her tarağın (GB1–GB6) bir rack (480 kurs) başına tüketeceği iplik uzunluğu (cm/rack), dtex ağırlığı ve levent oranları Analiz sekmesinde çıkarılır.',
          'Üretim Kartı Dışa Aktarımı: Tablo sekmesindeki zincir hareket kodları, tahar dizilimi ve rack tansiyon bilgileri PDF veya CSV formatında tezgah operatörüne teslim edilmeye hazırdır.',
        ],
      },
    ],
  },
  {
    id: 'desen-surum-ve-guvenlik',
    category: 'Arşiv & Destek',
    title: 'Özel Desen Arşivi, Sürüm Kontrolü ve Destek Sistemi',
    summary:
      'Her hesaba özel izole desen kütüphanesi, değişiklik geçmişi geri yükleme ve süper yönetici destek hattı kullanımı.',
    readMinutes: 4,
    tags: ['sürüm', 'versiyon', 'kütüphane', 'destek', 'ayarlar', 'tema', 'güvenlik'],
    sections: [
      {
        heading: 'Kişiye Özel Desen İzolasyonu ve Sürüm Geçmişi',
        body: 'WARPKNITT üzerinde kaydettiğiniz her özel desen yalnızca kendi hesabınıza tanımlanır ve diğer kullanıcılar tarafından görülmez. Aynı desen üzerinde yeni bir revizyon kaydettiğinizde otomatik olarak v1, v2, v3 şeklinde sürüm numarası artar.',
        bullets: [
          'Sürümler Penceresi: Kütüphane (Desenler) ekranındaki "Kayıtlılarım" filtresinden "Sürümler" düğmesine basarak önceki herhangi bir tarihteki versiyona tek tıkla geri dönebilirsiniz.',
          'Göz Dostu 8 Çalışma Teması: Ayarlar bölümünden uzun mesailerde gözü yormayan 8 farklı koyu/aydınlık tema (Antrasit Stüdyo, VS Code Dark+, Nord Polar Night, Quiet Light vb.) arasından seçim yapabilirsiniz.',
        ],
      },
      {
        heading: 'Doğrudan Teknik Destek',
        body: 'Ayarlar > Destek Taleplerim sekmesinden veya ana sayfadaki İletişim formundan desen uyarlama, makine profili ya da üyelik konularında talep açabilirsiniz. Tüm destek mesajları süper yönetici tarafından doğrudan yanıtlanır ve yanıtlar hesabınızda canlı olarak görüntülenir.',
      },
    ],
  },
  {
    id: 'sss',
    category: 'Sıkça Sorulan Sorular',
    title: 'Sıkça Sorulan Sorular (SSS)',
    summary:
      'Raşel/triko makineleri uyumluluğu, demo limitleri, ödeme aktivasyonu ve veri güvenliği hakkında merak edilenler.',
    readMinutes: 4,
    tags: ['sss', 'soru', 'demo', 'havale', 'eft', 'raşel', 'triko', 'karl mayer'],
    sections: [
      {
        heading: 'Hangi çözgülü örme makineleriyle uyumludur?',
        body: 'WARPKNITT; standart Raşel (Raschel), Çift Plakalı Raşel (Double Needle Bar), Triko (Tricot) ve Çok Taraklı Dantel/Tül makinelerinin tamamı için geçerli uluslararası zincir notasyonu ve E12–E40 fayn standartlarıyla çalışır.',
      },
      {
        heading: 'Demo hesabında neden yalnızca 2 tarak kullanabiliyorum?',
        body: '15 dakikalık demo ve deneme hesapları sistemi değerlendirmeniz için en fazla 2 tarak (GB1–GB2) kapasitesiyle sınırlandırılmıştır. Atölye, Profesyonel veya Kurumsal paketlere geçtiğinizde 6 tarak (GB1–GB6) sınırsız açılır.',
      },
      {
        heading: 'Havale / EFT sonrasında lisansım ne zaman aktifleşir?',
        body: 'Fiyatlandırma sayfasından talebinizi gönderdiğinizde yönetici konsoluna anında düşer. Onay verildiğinde hesabınız aynı dakika açılır ve bilgilendirme e-postası adresinize iletilir.',
      },
      {
        heading: 'Önceki kaydettiğim desenler ve makine ayarlarım korunur mu?',
        body: 'Evet. Hesabınıza tanımlanan tüm özel desenler, sürüm geçmişleri ve kayıtlı makine profilleri güvenli bulut veritabanında saklanır ve dilediğiniz bilgisayardan erişilebilir.',
      },
    ],
  },
  {
    id: 'klavye-kisayollari',
    category: 'Verimlilik & Kısayollar',
    title: 'Tüm Klavye Kısayolları ve Hızlı Çalışma Rehberi',
    summary:
      'Simülasyon, Desen Editörü toplu seçim/taşıma, 4 Adımlı Tablo ve genel stüdyo kısayollarının eksiksiz listesi.',
    readMinutes: 4,
    tags: ['kısayol', 'klavye', 'shortcut', 'toplu seç', 'toplu taşı', 'ctrl+s', 'ctrl+k', 'büyüteç', 'space'],
    shortcutGroups: getAllShortcutGroups(),
    sections: [
      {
        heading: 'Üst Çubuktan Sayfaya Özel Kısayol Rehberi',
        body: 'Çalışma alanındayken üst başlık çubuğundaki "Kısayollar" düğmesine tıklayarak veya herhangi bir anda klavyeden ? tuşuna basarak yalnızca bulunduğunuz ekrana özel aktif kısayolları animasyonlu olarak görüntüleyebilirsiniz.',
        bullets: [
          'Her modülün (Simülasyon, Editör, Tablo, Analiz, Makine, Planlayıcı, Taraklar) kendi özel kısayol seti vardır.',
          'Desen Editöründe Shift + Sürükle ile birden fazla kursu kutu içine alıp ok tuşlarıyla (← → ↑ ↓) topluca kaydırabilir, Ctrl+C / Ctrl+V / Ctrl+D ile anında çoğaltabilirsiniz.',
          'Simülasyon ekranında H tuşu kumaşı yatay tam sığdırır, L tuşu 4x ProCAD büyüteci açar, Space ise kurs akışını başlatır/durdurur.',
        ],
        tip: 'Metin veya sayı kutularına yazı yazarken tek harfli kısayollar (Space, L, T, H, V, X, ?) otomatik olarak devre dışı bırakılır; böylece veri girişi sırasında yanlış tetikleme yaşanmaz.',
      },
    ],
  },
];
