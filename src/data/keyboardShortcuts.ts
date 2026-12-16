import { ActiveTab } from '../types';

export interface ShortcutItem {
  keys: string[];
  action: string;
  detail?: string;
}

export interface ShortcutGroup {
  id: string;
  tab?: ActiveTab | 'global';
  title: string;
  subtitle: string;
  items: ShortcutItem[];
}

export const GLOBAL_SHORTCUTS: ShortcutGroup = {
  id: 'global',
  tab: 'global',
  title: 'Genel Stüdyo Kısayolları',
  subtitle: 'Tüm ekranlarda geçerli ortak komutlar',
  items: [
    { keys: ['Ctrl', 'S'], action: 'Çalışma Alanını Kaydet', detail: 'Desen ve ayarları buluta manuel kaydeder' },
    { keys: ['Ctrl', 'K'], action: 'Hızlı Komut & Desen Ara', detail: 'Komut paleti ve desen arama penceresini açar' },
    { keys: ['?'], action: 'Sayfa Kısayollarını Aç / Kapat', detail: 'Aktif sayfanın klavye kısayol penceresini gösterir' },
    { keys: ['Esc'], action: 'Pencere / Seçimi Kapat', detail: 'Açık çekmece, menü, büyüteç veya seçimi kapatır' },
  ],
};

export const PAGE_SHORTCUTS: Record<ActiveTab, ShortcutGroup> = {
  simulation: {
    id: 'simulation',
    tab: 'simulation',
    title: 'Simülasyon Ekranı',
    subtitle: '2D Kumaş, Vektör 2D, 3D Kumaş ve 3D Tarak görünümleri',
    items: [
      { keys: ['Space'], action: 'Kurs Oynat / Durdur', detail: 'Kurs akışını veya 3D tarak animasyonunu başlatır/durdurur' },
      { keys: ['H'], action: 'Yatay Tam Sığdır', detail: 'Kumaşı görünüm genişliğine yatay olarak tam sığdırır' },
      { keys: ['L'], action: '4x ProCAD Büyüteç', detail: 'İmleç altında yüksek çözünürlüklü optik ilmek büyütecini açar' },
      { keys: ['T'], action: 'İğne & Taar Çekmecesi', detail: 'Üstteki tarak tahar matrisini açar veya kapatır' },
      { keys: ['['], action: 'Sol Araç Panelini Daralt', detail: 'Tuval alanını büyütmek için sol ayar panelini gizler/açar' },
      { keys: ['+', '-'], action: 'Yakınlaştır / Uzaklaştır', detail: '2D kumaş görünümünde büyütme oranını ayarlar' },
      { keys: ['Çift Tık'], action: 'Tarağı Pasif / Aktif Yap', detail: 'Tarak listesinde ilgili tarağı hızla gizler veya gösterir' },
    ],
  },
  editor: {
    id: 'editor',
    tab: 'editor',
    title: 'Desen Editörü',
    subtitle: 'Toplu seçim, toplu taşıma, kurs düzenleme ve tarak geçişleri',
    items: [
      { keys: ['Shift', 'Sürükle'], action: 'Kutu ile Toplu Seç (Marquee)', detail: 'Tuval üzerinde dikdörtgen çizerek birden fazla kursu seçer' },
      { keys: ['Shift', 'Tık'], action: 'Aralık Seçimi', detail: 'Son seçili kurstan tıklanan kursa kadar tüm aralığı seçer' },
      { keys: ['Ctrl', 'Tık'], action: 'Tekli Seçim Ekle / Çıkar', detail: 'Tıklanan kursu mevcut seçime ekler veya çıkarır' },
      { keys: ['Sürükle'], action: 'Seçili Noktaları Toplu Taşı', detail: 'Seçili herhangi bir noktayı sürükleyerek tüm seçimi kaydırır' },
      { keys: ['←', '→'], action: 'Seçimi Yatay Kaydır (±1 İğne)', detail: 'Shift ile birlikte basıldığında ±2 iğne kaydırır' },
      { keys: ['↑', '↓'], action: 'Seçili Kursları Yukarı / Aşağı Taşı', detail: 'Seçili kurs bloğunun desen içindeki sırasını kaydırır' },
      { keys: ['Ctrl', 'A'], action: 'Tüm Kursları Seç', detail: 'Aktif taraktaki tüm kurs satırlarını seçime alır' },
      { keys: ['Ctrl', 'C'], action: 'Seçili Kursları Kopyala', detail: 'Seçili kurs bloğunu panoya kopyalar' },
      { keys: ['Ctrl', 'V'], action: 'Kopyalanan Kursları Yapıştır', detail: 'Seçimin hemen altına kopyalanan satırları ekler' },
      { keys: ['Ctrl', 'D'], action: 'Seçili Kursları Çoğalt', detail: 'Seçili satırların bir kopyasını hemen altına ekler' },
      { keys: ['X'], action: 'Atlama (Skip) Aç / Kapat', detail: 'Seçili kurslarda aktif tarak için atlama durumunu değiştirir' },
      { keys: ['Del'], action: 'Seçili Kursları Sil', detail: 'Seçili satırları tablodan kaldırır (en az 1 satır kalır)' },
      { keys: ['Ctrl', 'Z'], action: 'Geri Al (Undo)', detail: 'Son yapılan desen düzenlemesini geri alır' },
      { keys: ['Ctrl', 'Y'], action: 'İleri Al (Redo)', detail: 'Geri alınan düzenlemeyi tekrar uygular' },
      { keys: ['1', '–', '6'], action: 'Aktif Tarak Seç (GB1–GB6)', detail: 'Sayı tuşlarıyla düzenlenecek tarağa anında geçer' },
      { keys: ['V'], action: 'Seçim / Çizim Modu Geçişi', detail: 'Tuvalde sürüklemeyi kutu seçimi veya nokta çizimi yapar' },
      { keys: ['H'], action: 'Kaydır (El) Modu', detail: 'Çizimi kilitleyip tuvalde serbest kaydırma yapar' },
      { keys: ['Çift Tık'], action: 'Kurs Atlaması (Skip)', detail: 'Tuvalde bir kursa çift tıklayarak atlama durumunu değiştirir' },
    ],
  },
  table: {
    id: 'table',
    tab: 'table',
    title: '4 Adımlı Makine Tablosu',
    subtitle: 'Adım hücresi düzenleme, atlama ve tablo navigasyonu',
    items: [
      { keys: ['Enter'], action: 'Hücre Değerini Onayla', detail: 'Düzenlenen adım değerini kaydedip bir sonraki adıma geçer' },
      { keys: ['Tab'], action: 'Sonraki Tarak Hücresi', detail: 'Aynı satırdaki bir sonraki tarak sütununa geçer' },
      { keys: ['Ctrl', 'Z'], action: 'Tablo Değişikliğini Geri Al', detail: '4 adımlı tabloda yapılan son manuel değişikliği geri alır' },
      { keys: ['Çift Tık'], action: 'Adım Atlamasını Değiştir', detail: 'İlgili adım hücresini atlama (skip) olarak işaretler' },
    ],
  },
  analysis: {
    id: 'analysis',
    tab: 'analysis',
    title: 'Teknik Analiz & Gerilim',
    subtitle: 'Maliyet, gramaj, levent sarım ve gerilim raporları',
    items: [
      { keys: ['Ctrl', 'S'], action: 'Analiz Ayarlarını Kaydet', detail: 'Makine ve desen güncellemelerini kalıcı olarak kaydeder' },
      { keys: ['Ctrl', 'K'], action: 'Başka Desene Geç', detail: 'Analiz kıyaslaması için hızlıca başka desen açar' },
    ],
  },
  library: {
    id: 'library',
    tab: 'library',
    title: 'Desen Kütüphanesi',
    subtitle: 'Arşiv arama, filtreleme ve sürüm yönetimi',
    items: [
      { keys: ['Ctrl', 'K'], action: 'Hızlı Desen Ara', detail: 'Tüm kütüphane ve kayıtlı desenlerde anında arama yapar' },
      { keys: ['Esc'], action: 'Önizleme / Sürüm Penceresini Kapat', detail: 'Açık sürüm geçmişi veya detay penceresini kapatır' },
    ],
  },
  machine: {
    id: 'machine',
    tab: 'machine',
    title: 'Makine Profili',
    subtitle: 'Fayn (E), çalışma eni, devir ve tezgah profilleri',
    items: [
      { keys: ['Enter'], action: 'Sayısal Değeri Uygula', detail: 'Girilen fayn, en veya RPM değerini anında hesaplar' },
      { keys: ['Ctrl', 'S'], action: 'Makine Profilini Kaydet', detail: 'Güncel makine profilini hesabınıza kaydeder' },
    ],
  },
  planner: {
    id: 'planner',
    tab: 'planner',
    title: 'Hedef Tel Planlayıcı',
    subtitle: 'Tahar optimizasyonu ve eşit tel dağıtımı',
    items: [
      { keys: ['Enter'], action: 'Hedef Tel Hesabını Yenile', detail: 'Girilen hedef tel sayısına göre dağıtımı günceller' },
      { keys: ['Ctrl', 'S'], action: 'Uygulanan Planı Kaydet', detail: 'Desene uygulanan tahar planını kaydeder' },
    ],
  },
  combs: {
    id: 'combs',
    tab: 'combs',
    title: 'Tarak & İplikler',
    subtitle: 'GB1–GB6 dtex, tansiyon, renk ve katman ayarları',
    items: [
      { keys: ['Tab'], action: 'Sonraki İplik Alanı', detail: 'dtex, tansiyon ve iplik tipi kutuları arasında hızla geçer' },
      { keys: ['Ctrl', 'S'], action: 'Tarak Ayarlarını Kaydet', detail: 'İplik ve tarak değişikliklerini buluta kaydeder' },
    ],
  },
  settings: {
    id: 'settings',
    tab: 'settings',
    title: 'Ayarlar & Hesap',
    subtitle: 'Tema paleti, okunaklılık ölçeği ve destek talepleri',
    items: [
      { keys: ['Ctrl', 'S'], action: 'Görünüm Tercihlerini Kaydet', detail: 'Seçili tema ve ölçek tercihini profilinize kaydeder' },
      { keys: ['Ctrl', 'K'], action: 'Modüller Arası Geçiş', detail: 'İstediğiniz çalışma sekmesine tek komutla geçer' },
    ],
  },
  logs: {
    id: 'logs',
    tab: 'logs',
    title: 'Sistem Logları',
    subtitle: 'Erişim kayıtları ve oturum denetimi',
    items: [
      { keys: ['Ctrl', 'K'], action: 'Hızlı Gezinme', detail: 'Yönetim ve stüdyo sekmeleri arasında geçiş yapar' },
    ],
  },
  admin: {
    id: 'admin',
    tab: 'admin',
    title: 'Yönetim Konsolu',
    subtitle: 'Kullanıcı davetleri, lisans ve destek yönetimi',
    items: [
      { keys: ['Ctrl', 'K'], action: 'Hızlı Gezinme', detail: 'Stüdyo modüllerine anında geçiş yapar' },
      { keys: ['Esc'], action: 'Açık Modalı Kapat', detail: 'Düzenleme veya onay penceresini kapatır' },
    ],
  },
};

export function getAllShortcutGroups(): ShortcutGroup[] {
  return [
    GLOBAL_SHORTCUTS,
    PAGE_SHORTCUTS.simulation,
    PAGE_SHORTCUTS.editor,
    PAGE_SHORTCUTS.table,
    PAGE_SHORTCUTS.machine,
    PAGE_SHORTCUTS.planner,
    PAGE_SHORTCUTS.combs,
    PAGE_SHORTCUTS.analysis,
    PAGE_SHORTCUTS.library,
    PAGE_SHORTCUTS.settings,
  ];
}
