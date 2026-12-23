import React, { useEffect, useState } from 'react';
import { ActiveTab } from '../../types';
import {
  Activity,
  ArrowRight,
  BookOpen,
  Box,
  Compass,
  FileText,
  Grid3X3,
  Layers,
  MousePointerClick,
  Play,
  Repeat,
  Ruler,
  Settings,
  Sliders,
  Sparkles,
  Table2,
  X,
  ZoomIn,
} from 'lucide-react';

interface InteractiveGuideDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  activeTab: ActiveTab;
  onJumpToTab: (tab: ActiveTab) => void;
  onStartTour: () => void;
}

type GuideDrawerTab = 'screen' | 'stitches' | 'workflow';

interface ScreenGuideCard {
  title: string;
  body: string;
  tip: string;
  icon: React.ComponentType<{ className?: string }>;
}

const SCREEN_GUIDES: Record<
  string,
  { heading: string; subtitle: string; cards: ScreenGuideCard[] }
> = {
  simulation: {
    heading: 'Simülasyon Stüdyosu (2D & 3D)',
    subtitle: 'Kumaş yapısını gerçek zamanlı 2D vektör, 3D iplik dokusu ve tarak kinematiğiyle inceleyin.',
    cards: [
      {
        title: '4 Görünüm Modu Arasında Anında Geçiş',
        body: 'Üst çubuktaki Kumaş 2D, Vektör 2D, 3D Kumaş ve 3D Tarak sekmeleriyle aynı deseni farklı mühendislik açılarından inceleyin.',
        tip: 'İpucu: 1, 2, 3, 4 tuşları veya üst sekmelerle anında geçiş yapın.',
        icon: Box,
      },
      {
        title: 'İmleç Odaklı Yakınlaştırma & 4x Büyüteç',
        body: 'Yakınlaştırma imlecin bulunduğu noktaya odaklanır; sağ üstteki Yatay/Dikey Sığdır butonlarıyla kadrajı sıfırlayabilirsiniz. Büyüteç (L) imleç altını 4x büyütür.',
        tip: 'İpucu: Çift tıklama veya Yatay Tam Sığdır ile kadrajı sıfırlayın.',
        icon: ZoomIn,
      },
      {
        title: 'Katman & İplik Rengi Kontrolü',
        body: 'Sol paneldeki Gelişmiş Ayarlar ile sıklık, dtex ölçeği ve iplik bükümünü değiştirin; İp Renkleri açılır alanından tarakları ayırın.',
        tip: 'İpucu: Tarakları tek tek gizleyip yalnızca zemin veya desen tarağını inceleyebilirsiniz.',
        icon: Layers,
      },
      {
        title: '3D Kumaş ve Tarak Kinematiği',
        body: '3D Kumaş görünümünde fareyle döndürüp yakınlaşın; 3D Tarak görünümünde kurs kurs iğne-tarak çakışmalarını kontrol edin.',
        tip: 'İpucu: Space tuşuyla 3D Tarak animasyonunu başlatıp durdurabilirsiniz.',
        icon: Play,
      },
    ],
  },
  editor: {
    heading: 'Etkileşimli Desen Editörü',
    subtitle: 'İğne noktalarını sürükleyerek çizin, toplu seçin ve canlı önizlemeyle doğrulayın.',
    cards: [
      {
        title: 'Nokta Tıklama & Çizim',
        body: 'Aktif tarağı seçin ve ızgara üzerinde ilgili kurs-iğne hücresine tıklayarak atlama zincirini anında oluşturun.',
        tip: 'İpucu: Ctrl+Z / Ctrl+Y ile yaptığınız her adımı geri veya ileri alın.',
        icon: MousePointerClick,
      },
      {
        title: 'Toplu Seçim & Kaydırma (Marquee)',
        body: 'Seçim aracıyla birden fazla kursu çerçeve içine alın; ok tuşlarıyla sağa-sola kaydırın, kopyalayın veya ters çevirin.',
        tip: 'İpucu: Shift + tıklama ile ardışık kurs aralığını hızlıca seçebilirsiniz.',
        icon: Grid3X3,
      },
      {
        title: 'Canlı Kumaş Önizleme Penceresi',
        body: 'Yüzer canlı önizleme penceresi, editörde değiştirdiğiniz her iğne değerini anında örgü kumaş olarak yansıtır.',
        tip: 'İpucu: Önizleme penceresini kenarından sürükleyip boyutlandırabilirsiniz.',
        icon: Sparkles,
      },
      {
        title: 'Emniyet Sınırı & Çakışma Koruması',
        body: 'Maksimum atlama sınırını aşan hücreler anında uyarılır ve Akıllı Asistan tek tıkla ilgili kursa odaklanır.',
        tip: 'İpucu: Çift taraflı simetri için Mirror (Aynala) butonlarını kullanın.',
        icon: Activity,
      },
    ],
  },
  table: {
    heading: '4 Adımlı Makine Desen Zinciri',
    subtitle: 'Her kurs için ÖN → OV → AR → UN zincir değerlerini ve ilmek modlarını yönetin.',
    cards: [
      {
        title: '4 Adımlı Zincir Yapısı',
        body: 'Her kurs otomatik olarak Adım 1 (İğne Önü), Adım 2 (Overlap), Adım 3 (İğne Arkası) ve Adım 4 (Underlap) olarak hesaplanır.',
        tip: 'İpucu: Tabloda yaptığınız değişiklikler 2D ve 3D simülasyonu doğrudan günceller.',
        icon: Table2,
      },
      {
        title: 'Tarak Bazlı İlmek Türü Seçimi',
        body: 'Her tarak için Kapalı, Açık, Zincir, Trikot, Kord, Atlas, Çift Ray veya Atkı ilmek modlarından birini atayın.',
        tip: 'İpucu: "İlmek Türleri & 4 Adım" sekmesinden her ilmeğin görsel farkını inceleyin.',
        icon: Repeat,
      },
      {
        title: 'Hücre Kilitleme & Kurs Atlama',
        body: 'Kritik zincir değerlerini kilitleyerek otomatik hesaplamadan koruyabilir veya belirli kurslarda atlama (skip) tanımlayabilirsiniz.',
        tip: 'İpucu: Kilitli hücreler manuel değerini korur ve toplu hesaplamada değişmez.',
        icon: Sliders,
      },
      {
        title: 'Hızlı Dışa Aktarım & Makine Kodu',
        body: 'Tabloyu doğrudan PDF veya CSV olarak dışa aktararak Karl Mayer / Raschel makine operatörüne hazır zincir föyü verin.',
        tip: 'İpucu: Üst bardaki Kaydet & Dışa Aktar menüsünden Detaylı Teknik PDF alabilirsiniz.',
        icon: FileText,
      },
    ],
  },
  planner: {
    heading: 'Hedef Tel & Taar Planlayıcı',
    subtitle: 'Kumaş eni, fayn ve rapor tekrarına göre hatasız tel sayısı ve çözgü levent planı oluşturun.',
    cards: [
      {
        title: 'Otomatik Toplam Tel Hesabı',
        body: 'Kumaş eni (cm) ve makine fayn (E) değerinden toplam aktif iğne sayısı ve tam rapor tekrar adedi anında hesaplanır.',
        tip: 'İpucu: Kenar emniyet telleri için rapor payını kontrol edin.',
        icon: Ruler,
      },
      {
        title: 'Tarak Bazlı Dolu / Boş Taar',
        body: '1 Dolu / 1 Boş, Tam Dolu veya özel tekrar dizilimlerini seçerek her tarağın gerçek tel sayısını belirleyin.',
        tip: 'İpucu: Boş kalan aktif taraklar Akıllı Asistan tarafından otomatik uyarılır.',
        icon: Layers,
      },
      {
        title: 'Levent (Beam) Dağılımı',
        body: 'Her tarağın tel sayısını çözgü leventlerine paylaştırıp üretim öncesi levent hazırlık listesi oluşturun.',
        tip: 'İpucu: Farklı dtex iplikleri ayrı taraklarda gruplayın.',
        icon: Sliders,
      },
      {
        title: 'Doğrudan Analize Aktarım',
        body: 'Belirlenen tel sayıları, Teknik Analiz sekmesindeki iplik tüketimi (kg) ve maliyet hesabına otomatik yansır.',
        tip: 'İpucu: Değişiklik sonrası Ctrl+S ile çalışma alanını kaydedin.',
        icon: Activity,
      },
    ],
  },
  machine: {
    heading: 'Makine Profili & Emniyet',
    subtitle: 'Fayn (E), kurs/cm sıklığı, RPM hızı ve vardiya parametrelerini yapılandırın.',
    cards: [
      {
        title: 'Makine Tipi & Fayn (Gauge)',
        body: 'E18, E22, E28 veya E32 fayn seçimi tüm tel, en, iplik gramajı ve 3D iğne aralığı hesaplarının temelini oluşturur.',
        tip: 'İpucu: Fayn arttıkça 1 cm içindeki iğne sayısı ve iplik inceliği artar.',
        icon: Settings,
      },
      {
        title: 'Devir (RPM) & Emniyet Limitleri',
        body: 'Çalışma devri (RPM) tanımlı maksimum güvenli hızın üzerine çıktığında üst bardaki sağlık rozeti anında uyarır.',
        tip: 'İpucu: Akıllı Asistan tek tıkla devri güvenli sınıra çekebilir.',
        icon: Activity,
      },
      {
        title: 'Kurs Sıklığı (Kurs/cm) & Fire',
        body: 'Kurs/cm ve varsayılan fire yüzdesi (%) üretim metrajı, günlük kapasite ve brüt iplik tüketimini belirler.',
        tip: 'İpucu: Gerçek makine denemesindeki kurs/cm ölçümünü buraya girin.',
        icon: Ruler,
      },
      {
        title: 'Vardiya & Enerji Maliyeti',
        body: 'Vardiya saatleri ve makine güç tüketimi parametreleriyle 500m / 1000m siparişlerin tahmini üretim süresini hesaplayın.',
        tip: 'İpucu: Analiz sekmesinde "1 Gün" butonu bu profilden otomatik hesaplanır.',
        icon: Sparkles,
      },
    ],
  },
  combs: {
    heading: 'Tarak & İplik Yönetimi',
    subtitle: 'GB1–GB6 taraklarının aktiflik, dtex, tansiyon, katman (Z-Index) ve taar ayarlarını düzenleyin.',
    cards: [
      {
        title: 'Tarak Aktif / Pasif & Katman (Z)',
        body: 'Her tarağa benzersiz Z-Index katmanı vererek 3D görünümde ve kinematik kontrolde çakışmasız örgü elde edin.',
        tip: 'İpucu: İki tarak aynı Z katmanındaysa Akıllı Asistan tek tıkla ayırır.',
        icon: Layers,
      },
      {
        title: 'İplik Kalınlığı (dtex) & Renk',
        body: 'Her tarak için gerçek dtex değeri ve yüksek kontrastlı iplik rengi seçin; 3D iplik çapı dtex değerine göre ölçeklenir.',
        tip: 'İpucu: Renkler birbirine yakınsa Akıllı Asistan kontrastı otomatik iyileştirir.',
        icon: Sparkles,
      },
      {
        title: 'İplik Tansiyonu (cN) Dengesi',
        body: 'Taraklar arası tansiyon farkını 12 cN altında ve 16–20 cN güvenli bandında tutarak kumaş büzülmesini önleyin.',
        tip: 'İpucu: Zemin tarağı genellikle desen tarağından 1–2 cN daha gergin olur.',
        icon: Activity,
      },
      {
        title: 'Hızlı Taar Dizilimi',
        body: 'Her tarak için dolu/boş iğne gözlerini tıklayarak veya hazır taar şablonlarıyla saniyeler içinde tanımlayın.',
        tip: 'İpucu: Taar değişikliği anında 2D ve 3D simülasyona yansır.',
        icon: Grid3X3,
      },
    ],
  },
  analysis: {
    heading: 'Teknik Analiz & Mühendislik Raporu',
    subtitle: 'İplik tüketimi, dinamik gerilim grafiği, tek tıkla düzeltmeler ve PDF teknik dosya.',
    cards: [
      {
        title: 'Akıllı Öneriler & Tek Tıkla Düzeltme',
        body: 'Tespit edilen devir, tansiyon, sınır ve çakışma sorunlarını doğrudan kart üzerindeki Uygula butonuyla düzeltin.',
        tip: 'İpucu: Uygulanan her düzeltme Ctrl+Z ile geri alınabilir.',
        icon: Sparkles,
      },
      {
        title: 'İplik Tüketimi & Maliyet Hesabı',
        body: 'Hedef metraj (100m, 500m, 1000m veya 1 Gün) ve fire oranı ile net/brüt kg ve iplik maliyetini anlık görün.',
        tip: 'İpucu: İplik kg fiyatını güncel piyasa değerine göre değiştirebilirsiniz.',
        icon: Ruler,
      },
      {
        title: 'Kurs Bazlı Gerilim Grafiği',
        body: 'Her kursta oluşan pik iplik gerilimini emniyet çizgisiyle karşılaştırarak kopuş riski yüksek kursları yakalayın.',
        tip: 'İpucu: Pik gerilim yüksekse ilgili kursta atlama mesafesini yumuşatın.',
        icon: Activity,
      },
      {
        title: 'Üretime Hazır PDF Teknik Dosya',
        body: 'Makine profili, tarak tüketim tablosu, uyarılar ve mühendislik notlarını tek tıkla kurumsal PDF olarak indirin.',
        tip: 'İpucu: Teknik not alanına operatör için özel levent talimatları ekleyebilirsiniz.',
        icon: FileText,
      },
    ],
  },
  library: {
    heading: 'Desen Kütüphanesi & Versiyonlar',
    subtitle: 'Kayıtlı desenlerinizi arayın, filtreleyin, kopyalayın ve versiyon geçmişine dönün.',
    cards: [
      {
        title: 'Hızlı Desen Değiştirme',
        body: 'Üst çubuktaki aktif desen adına tıklayarak kütüphaneye gitmeden son desenler arasında tek tıkla geçiş yapın.',
        tip: 'İpucu: Ctrl+K komut paletiyle tüm desenlerde anında arama yapabilirsiniz.',
        icon: Compass,
      },
      {
        title: 'Kategorize & Favori Arşivi',
        body: 'Tül, perde, file, teknik tekstil veya özel müşteri desenlerinizi kategori ve arama filtresiyle düzenleyin.',
        tip: 'İpucu: Mevcut deseni bozmadan "Farklı Kaydet" ile yeni varyant üretin.',
        icon: BookOpen,
      },
      {
        title: 'Versiyon Geçmişi (Snapshot)',
        body: 'Önemli revizyonları versiyon geçmişinden karşılaştırıp tek tıkla eski bir sürüme geri dönebilirsiniz.',
        tip: 'İpucu: Aktif desen menüsündeki "Versiyon Geçmişi" butonu her sekmeden erişilebilir.',
        icon: Repeat,
      },
      {
        title: 'JSON İçe / Dışa Aktarım',
        body: 'Desen dosyalarınızı ekip arkadaşlarınızla JSON formatında paylaşın veya yedek arşivi oluşturun.',
        tip: 'İpucu: Üst sağdaki Kaydet & Dışa Aktar menüsünden JSON dışa aktarabilirsiniz.',
        icon: FileText,
      },
    ],
  },
};

interface StitchGuideSpec {
  id: string;
  name: string;
  code: string;
  formula: string;
  summary: string;
  color: string;
  path: string;
  secondPath?: string;
}

const STITCH_SPECS: StitchGuideSpec[] = [
  {
    id: 'closed_lap',
    name: 'Kapalı İlmek',
    code: '1-0 / 1-2',
    formula: 'ÖN: N · OV: N+1 · AR: N+2 · UN: N+1',
    summary: 'Overlap ve Underlap zıt yönlerde çaprazlanır; yüksek boyutsal stabilite sağlar.',
    color: '#38BDF8',
    path: 'M 14 48 C 18 32, 34 32, 32 18 C 30 8, 16 8, 18 22 C 20 34, 42 36, 52 14',
  },
  {
    id: 'open_lap',
    name: 'Açık İlmek',
    code: '1-0 / 2-3',
    formula: 'ÖN: N · OV: N+1 · AR: N+1 · UN: N+2',
    summary: 'Overlap ve Underlap aynı yönde ilerler; paralel açık U bacaklı yumuşak tuşe verir.',
    color: '#34D399',
    path: 'M 12 48 L 16 20 C 16 10, 30 10, 30 20 L 34 42 C 36 48, 44 46, 52 18',
  },
  {
    id: 'pillar',
    name: 'Zincir (Pillar)',
    code: '1-0 / 0-1',
    formula: 'ÖN: N · OV: N+1 · AR: N+1 · UN: N',
    summary: 'Tek iğne sütunu boyunca dikey bağ oluşturur; file ve şeritlerin ana omurgasıdır.',
    color: '#F59E0B',
    path: 'M 32 50 C 20 44, 22 32, 32 28 C 42 24, 42 12, 32 10 C 22 12, 22 24, 32 28',
  },
  {
    id: 'tricot',
    name: 'Trikot (1×1)',
    code: '1-0 / 1-2',
    formula: '±1 iğne zikzak · dengeli yüzey',
    summary: 'Komşu iki iğne arasında düzenli zikzak yaparak esnek ve pürüzsüz zemin örer.',
    color: '#A78BFA',
    path: 'M 12 48 C 12 36, 22 36, 22 44 L 38 18 C 38 10, 48 10, 48 18 L 32 42',
  },
  {
    id: 'cord',
    name: 'Kord (2×1)',
    code: '1-0 / 2-3',
    formula: '±2 iğne uzun underlap · yüksek en stabilitesi',
    summary: 'Uzun yatay atlamaları sayesinde enine çekmeyi azaltır, tok ve dayanıklı doku üretir.',
    color: '#F43F5E',
    path: 'M 8 46 L 14 26 C 14 18, 22 18, 22 26 L 46 38 L 54 18 C 54 12, 60 12, 60 18',
  },
  {
    id: 'atlas',
    name: 'Atlas (Kademeli)',
    code: '1-0 / 1-2 / 2-3 / 2-1',
    formula: 'Çok kurslu diyagonal gidiş-dönüş',
    summary: 'Birden fazla kurs boyunca tek yönde ilerleyip geri dönerek parlak dalgalı yüzey verir.',
    color: '#FB923C',
    path: 'M 8 48 L 20 36 L 34 24 L 48 14 L 34 10 L 20 22 L 10 34',
  },
  {
    id: 'double_bed',
    name: 'Çift Ray (Double)',
    code: 'Ön + Arka Yatak',
    formula: 'Çift iğne yatağı senkron bağlantı',
    summary: 'Ön ve arka yatak ilmeklerini birleştirerek hacimli spacer veya çift yüzlü yapı kurar.',
    color: '#2DD4BF',
    path: 'M 12 46 C 18 22, 26 22, 32 44 C 38 22, 46 22, 52 44',
    secondPath: 'M 16 14 C 22 36, 30 36, 36 14 C 42 36, 50 36, 56 14',
  },
  {
    id: 'inlay',
    name: 'Atkı (Inlay)',
    code: '0-0 / 3-3',
    formula: 'İlmek oluşturmadan yatay dolgu',
    summary: 'İğne kancasına girmeden ilmek bacakları arasından yatay geçerek dolgu ve desen çizer.',
    color: '#E879F9',
    path: 'M 6 38 Q 20 30, 32 34 T 58 26 M 6 22 Q 20 14, 32 18 T 58 12',
  },
];

const WORKFLOW_STEPS: Array<{
  step: number;
  title: string;
  desc: string;
  tab: ActiveTab;
  buttonLabel: string;
}> = [
  {
    step: 1,
    title: 'Makine Profili & Fayn (E)',
    desc: 'Fayn (E18–E32), kurs/cm sıklığı, RPM hızı ve emniyet limitlerini makinenize göre belirleyin.',
    tab: 'machine',
    buttonLabel: 'Makine Profiline Git',
  },
  {
    step: 2,
    title: 'Hedef Tel & Tarak Taar Dizilimi',
    desc: 'Kumaş eninden toplam tel sayısını planlayın; GB1–GB6 taraklarının dtex, renk ve taar düzenini ayarlayın.',
    tab: 'planner',
    buttonLabel: 'Hedef Tel Planlayıcı',
  },
  {
    step: 3,
    title: 'Desen Editörü & 4 Adımlı Zincir Tablosu',
    desc: 'İğne atlamalarını görsel editörde çizin veya 4 Adımlı Makine Tablosunda ilmek türleriyle hassaslaştırın.',
    tab: 'table',
    buttonLabel: '4 Adımlı Tabloyu Aç',
  },
  {
    step: 4,
    title: '2D Vektör & 3D Kumaş Simülasyonu',
    desc: 'Kumaş 2D, Vektör 2D, 3D Kumaş ve 3D Tarak modlarıyla ilmek geometrisini ve çakışmaları doğrulayın.',
    tab: 'simulation',
    buttonLabel: 'Simülasyonu İncele',
  },
  {
    step: 5,
    title: 'Teknik Analiz, Düzeltme & PDF Dosyası',
    desc: 'Akıllı Asistan ile tek tıkla optimizasyon yapın, iplik tüketimini hesaplayın ve teknik PDF raporunu indirin.',
    tab: 'analysis',
    buttonLabel: 'Analiz & PDF Rapor',
  },
];

export const InteractiveGuideDrawer: React.FC<InteractiveGuideDrawerProps> = ({
  isOpen,
  onClose,
  activeTab,
  onJumpToTab,
  onStartTour,
}) => {
  const [drawerTab, setDrawerTab] = useState<GuideDrawerTab>('screen');

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const currentScreenGuide = SCREEN_GUIDES[activeTab] || SCREEN_GUIDES.simulation;

  return (
    <div
      className="fixed inset-0 z-[70] flex justify-end bg-black/55 backdrop-blur-xs wk-animate-fade"
      role="dialog"
      aria-modal="true"
      aria-label="Uygulama İçi Etkileşimli Kullanım Kılavuzu"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="relative w-full max-w-[460px] h-full bg-[#181F2C]/98 backdrop-blur-md border-l border-[#324056] shadow-2xl flex flex-col wk-drawer-right">
        {/* Header */}
        <div className="px-4 py-3.5 bg-[#131924] border-b border-[#253042] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#293241] border border-[#3B4C66] flex items-center justify-center shrink-0">
              <BookOpen className="w-4 h-4 text-[#98C1D9]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-[#F1F5F9] truncate">
                Etkileşimli Kullanım Kılavuzu
              </h2>
              <p className="text-[11px] text-[#8EA2BA] truncate">
                2 dakikada WarpKnitt CAD ustası olun
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Kılavuzu Kapat"
            className="w-8 h-8 rounded-lg bg-[#1D2432] hover:bg-[#293241] border border-[#324056] text-[#A7B7CC] hover:text-white inline-flex items-center justify-center cursor-pointer shrink-0 wk-press"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 3 Navigation Tabs */}
        <div className="px-3 pt-2.5 pb-2 bg-[#151B26] border-b border-[#253042] shrink-0">
          <div className="grid grid-cols-3 gap-1 bg-[#10151F] border border-[#253042] p-1 rounded-xl">
            {(
              [
                { id: 'screen', label: 'Bu Ekran' },
                { id: 'stitches', label: 'İlmek & 4 Adım' },
                { id: 'workflow', label: 'İş Akışı' },
              ] as const
            ).map((t) => {
              const active = drawerTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setDrawerTab(t.id)}
                  className={`h-8 px-2 rounded-lg text-[11px] font-bold transition-colors cursor-pointer wk-press ${
                    active
                      ? 'bg-[#3D5A80] text-[#E0FBFC] shadow-sm'
                      : 'text-[#8EA2BA] hover:text-[#F1F5F9]'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {drawerTab === 'screen' && (
            <div key={`screen-${activeTab}`} className="space-y-3 wk-tab-enter">
              <div className="p-3 rounded-xl bg-[#131924] border border-[#2B374C]">
                <div className="text-[10px] font-mono uppercase tracking-wider text-[#98C1D9]">
                  Aktif Ekran Rehberi
                </div>
                <h3 className="text-sm font-bold text-[#F1F5F9] mt-0.5">
                  {currentScreenGuide.heading}
                </h3>
                <p className="text-xs text-[#A7B7CC] leading-relaxed mt-1">
                  {currentScreenGuide.subtitle}
                </p>
              </div>

              <div className="space-y-2.5">
                {currentScreenGuide.cards.map((card, idx) => {
                  const Icon = card.icon;
                  return (
                    <div
                      key={card.title}
                      className="p-3 rounded-xl bg-[#1D2432] border border-[#324056] space-y-1.5 wk-card-hover"
                    >
                      <div className="flex items-center gap-2">
                        <span className="w-7 h-7 rounded-lg bg-[#151B26] border border-[#324056] flex items-center justify-center shrink-0 text-[#98C1D9]">
                          <Icon className="w-3.5 h-3.5" />
                        </span>
                        <div className="flex-1 min-w-0">
                          <div className="text-xs font-bold text-[#F1F5F9]">
                            {idx + 1}. {card.title}
                          </div>
                        </div>
                      </div>
                      <p className="text-[11px] text-[#C8D5E5] leading-relaxed">
                        {card.body}
                      </p>
                      <div className="text-[11px] text-[#98C1D9] bg-[#151B26] border border-[#253042] rounded-lg px-2.5 py-1.5">
                        {card.tip}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {drawerTab === 'stitches' && (
            <div key="stitches" className="space-y-3.5 wk-tab-enter">
              {/* 4-Step Visual Pipeline */}
              <div className="p-3 rounded-xl bg-[#131924] border border-[#2B374C] space-y-2.5">
                <div className="text-xs font-bold text-[#F1F5F9]">
                  4 Adımlı Örme Zinciri Nasıl Okunur?
                </div>
                <div className="grid grid-cols-4 gap-1.5 text-center">
                  {[
                    { code: 'Adım 1', tag: 'ÖN', label: 'İğne Önü Başlangıç', color: 'border-sky-500/50 text-sky-300' },
                    { code: 'Adım 2', tag: 'OV', label: 'Overlap (Üst Sarım)', color: 'border-emerald-500/50 text-emerald-300' },
                    { code: 'Adım 3', tag: 'AR', label: 'İğne Arkası Dönüş', color: 'border-amber-500/50 text-amber-300' },
                    { code: 'Adım 4', tag: 'UN', label: 'Underlap (Alt Geçiş)', color: 'border-violet-500/50 text-violet-300' },
                  ].map((st) => (
                    <div
                      key={st.tag}
                      className={`p-2 rounded-lg bg-[#1A2230] border ${st.color} space-y-0.5`}
                    >
                      <div className="text-[10px] font-mono opacity-80">{st.code}</div>
                      <div className="text-xs font-black font-mono">{st.tag}</div>
                      <div className="text-[10px] text-[#C8D5E5] leading-tight">{st.label}</div>
                    </div>
                  ))}
                </div>
                <p className="text-[11px] text-[#A7B7CC] leading-relaxed">
                  Tarak önce iğne önüne geçer (<strong className="text-sky-300">ÖN</strong>), iğne kancasına iplik yatırır (<strong className="text-emerald-300">OV</strong>), iğne arkasına döner (<strong className="text-amber-300">AR</strong>) ve bir sonraki iğneye kayar (<strong className="text-violet-300">UN</strong>).
                </p>
              </div>

              {/* Animated SVG Stitch Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {STITCH_SPECS.map((st) => (
                  <div
                    key={st.id}
                    className="p-2.5 rounded-xl bg-[#1D2432] border border-[#324056] space-y-2 wk-card-hover"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-xs font-bold text-[#F1F5F9] truncate">
                        {st.name}
                      </span>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#151B26] border border-[#253042] text-[#98C1D9] shrink-0">
                        {st.code}
                      </span>
                    </div>

                    {/* Live Animated SVG Mini Stitch Preview */}
                    <div className="h-14 rounded-lg bg-[#111722] border border-[#253042] flex items-center justify-center overflow-hidden">
                      <svg viewBox="0 0 64 56" className="w-full h-full" aria-hidden="true">
                        {/* Subtle needle grid dots */}
                        {[16, 32, 48].map((nx) =>
                          [16, 40].map((ny) => (
                            <circle
                              key={`${nx}-${ny}`}
                              cx={nx}
                              cy={ny}
                              r="1.7"
                              fill="#3B4C66"
                            />
                          ))
                        )}
                        <path
                          d={st.path}
                          fill="none"
                          stroke={st.color}
                          strokeOpacity="0.22"
                          strokeWidth="3"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                        <path
                          d={st.path}
                          fill="none"
                          stroke={st.color}
                          strokeWidth="2.6"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className="wk-stitch-draw"
                        />
                        {st.secondPath && (
                          <path
                            d={st.secondPath}
                            fill="none"
                            stroke="#F59E0B"
                            strokeWidth="2.2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            className="wk-stitch-draw"
                          />
                        )}
                      </svg>
                    </div>

                    <div className="text-[10px] font-mono text-[#98C1D9] truncate">
                      {st.formula}
                    </div>
                    <p className="text-[11px] text-[#C8D5E5] leading-snug">
                      {st.summary}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {drawerTab === 'workflow' && (
            <div key="workflow" className="space-y-3 wk-tab-enter">
              <div className="p-3 rounded-xl bg-[#131924] border border-[#2B374C]">
                <h3 className="text-sm font-bold text-[#F1F5F9]">
                  Sıfırdan Üretime 5 Adımlı İş Akışı
                </h3>
                <p className="text-xs text-[#A7B7CC] mt-1 leading-relaxed">
                  Yeni bir çözgülü örme desenini hatasız hazırlamak için aşağıdaki sırayı takip edip tek tıkla ilgili ekrana geçebilirsiniz.
                </p>
              </div>

              <div className="space-y-2.5">
                {WORKFLOW_STEPS.map((item) => {
                  const isCurrent = activeTab === item.tab;
                  return (
                    <div
                      key={item.step}
                      className={`p-3 rounded-xl border space-y-2 wk-card-hover ${
                        isCurrent
                          ? 'bg-[#212D40] border-[#98C1D9]/60'
                          : 'bg-[#1D2432] border-[#324056]'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <span
                          className={`w-6 h-6 rounded-full font-mono text-xs font-extrabold flex items-center justify-center shrink-0 mt-0.5 ${
                            isCurrent
                              ? 'bg-[#98C1D9] text-[#10151F]'
                              : 'bg-[#151B26] border border-[#324056] text-[#98C1D9]'
                          }`}
                        >
                          {item.step}
                        </span>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-[#F1F5F9]">
                              {item.title}
                            </span>
                            {isCurrent && (
                              <span className="text-[10px] font-mono text-emerald-300">
                                Buradasınız
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-[#C8D5E5] leading-relaxed mt-0.5">
                            {item.desc}
                          </p>
                        </div>
                      </div>
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            onJumpToTab(item.tab);
                            onClose();
                          }}
                          className="h-7 px-2.5 rounded-lg bg-[#293241] hover:bg-[#3D5A80] border border-[#3B4C66] text-[11px] font-semibold text-[#E0FBFC] inline-flex items-center gap-1.5 cursor-pointer wk-press"
                        >
                          <span>{item.buttonLabel}</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer: Launch Interactive Spotlight Tour */}
        <div className="px-4 py-3 bg-[#131924] border-t border-[#253042] flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              onClose();
              onStartTour();
            }}
            className="flex-1 h-9 px-3 rounded-xl bg-[#3D5A80] hover:bg-[#496B96] border border-[#98C1D9]/45 text-[#E0FBFC] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer wk-press"
          >
            <Compass className="w-4 h-4" />
            <span>Etkileşimli Ekran Turunu Başlat (5 Adım)</span>
          </button>
        </div>
      </aside>
    </div>
  );
};
