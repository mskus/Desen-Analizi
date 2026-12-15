import React, { useState, useEffect } from 'react';
import { PatternData } from '../types';
import { BookmarkPlus, X, Check, Lock, AlertTriangle, GitBranch } from 'lucide-react';
import { generatePatternThumbnail } from '../utils/thumbnailGenerator';
import { loadPatternTableExtras, savePatternTableExtras } from '../utils/patternTableCalc';

interface SavePatternModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode?: 'save' | 'new';
  currentPattern: PatternData;
  allPatterns: PatternData[];
  currentUserUid?: string;
  currentUserEmail?: string;
  isSuperAdmin?: boolean;
  onSavePattern: (newPattern: PatternData, versionNote?: string) => void;
}

export const SavePatternModal: React.FC<SavePatternModalProps> = ({
  isOpen,
  onClose,
  mode = 'save',
  currentPattern,
  allPatterns,
  currentUserUid,
  currentUserEmail,
  isSuperAdmin = false,
  onSavePattern,
}) => {
  const [title, setTitle] = useState(currentPattern.title);
  const [category, setCategory] = useState<PatternData['category']>(
    currentPattern.category || 'Teknik'
  );
  const [description, setDescription] = useState(currentPattern.description || '');
  const [difficulty, setDifficulty] = useState<PatternData['difficulty']>(
    currentPattern.difficulty || 'Orta'
  );
  const [tagsText, setTagsText] = useState((currentPattern.tags || []).join(', '));
  const [versionNote, setVersionNote] = useState('');
  const [successMode, setSuccessMode] = useState<'new' | 'overwrite' | null>(null);

  useEffect(() => {
    if (isOpen) {
      const baseTitle = currentPattern.title || '';
      setTitle(
        mode === 'new'
          ? baseTitle.toLowerCase().includes('(kopya)')
            ? baseTitle
            : `${baseTitle} (Kopya)`
          : baseTitle
      );
      setCategory(currentPattern.category || 'Teknik');
      setDescription(currentPattern.description || '');
      setDifficulty(currentPattern.difficulty || 'Orta');
      setTagsText((currentPattern.tags || []).join(', '));
      setVersionNote('');
      setSuccessMode(null);
    }
  }, [isOpen, mode, currentPattern]);

  if (!isOpen) return null;

  const isCreateNewMode = mode === 'new';
  const normalizedInputTitle = title.trim().toLocaleLowerCase('tr-TR');

  const isCurrentCustom = Boolean(
    currentPattern.id &&
      currentPattern.id !== 'default' &&
      (allPatterns || []).some(
        (p) => p.id === currentPattern.id && (Boolean(p.ownerUid) || p.id.startsWith('pat-'))
      )
  );

  const existingMatch = isCreateNewMode
    ? undefined
    : (isCurrentCustom
        ? (allPatterns || []).find((p) => p.id === currentPattern.id)
        : undefined) ||
      (normalizedInputTitle
        ? (allPatterns || []).find(
            (p) => (p.title || '').trim().toLocaleLowerCase('tr-TR') === normalizedInputTitle
          )
        : undefined);

  const isEditingOtherOwner = Boolean(
    !isCreateNewMode &&
      isSuperAdmin &&
      existingMatch?.ownerEmail &&
      currentUserEmail &&
      existingMatch.ownerEmail.toLowerCase() !== currentUserEmail.toLowerCase()
  );

  const nextVersionNumber = existingMatch
    ? (typeof existingMatch.version === 'number' && existingMatch.version >= 1
        ? existingMatch.version
        : 1) + 1
    : 1;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    const now = new Date();
    const formattedDate = `${now.getDate().toString().padStart(2, '0')}.${(
      now.getMonth() + 1
    )
      .toString()
      .padStart(2, '0')}.${now.getFullYear()} ${now
      .getHours()
      .toString()
      .padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;

    const targetId = existingMatch
      ? existingMatch.id
      : 'pat-' + Date.now().toString(36) + '-' + Math.random().toString(36).substring(2, 6);

    const extras = loadPatternTableExtras(currentPattern);
    savePatternTableExtras(targetId, extras);

    const thumbnail = generatePatternThumbnail(currentPattern);

    const resolvedOwnerUid =
      !isCreateNewMode &&
      isSuperAdmin &&
      existingMatch?.ownerUid &&
      existingMatch.ownerUid !== 'common_library'
        ? existingMatch.ownerUid
        : currentUserUid || currentPattern.ownerUid || 'local_user';
    const resolvedOwnerEmail =
      !isCreateNewMode && isSuperAdmin && existingMatch?.ownerEmail
        ? existingMatch.ownerEmail
        : currentUserEmail || currentPattern.ownerEmail;

    const parsedTags = Array.from(
      new Set(
        tagsText
          .split(',')
          .map((t) => t.trim().slice(0, 32))
          .filter(Boolean)
      )
    ).slice(0, 16);

    const cleanNote =
      versionNote.trim() ||
      (existingMatch ? `v${nextVersionNumber} güncellemesi` : 'İlk kayıt');

    const savedPattern: PatternData = {
      ...currentPattern,
      id: targetId,
      authorId: resolvedOwnerUid,
      ownerUid: resolvedOwnerUid,
      ...(resolvedOwnerEmail ? { ownerEmail: resolvedOwnerEmail } : {}),
      version: existingMatch ? existingMatch.version || 1 : 0,
      versionNote: cleanNote,
      tags: parsedTags,
      isFavorite: existingMatch ? Boolean(existingMatch.isFavorite) : false,
      thumbnail,
      title: title.trim(),
      category,
      description: description.trim(),
      difficulty,
      createdAt: existingMatch?.createdAt || formattedDate,
      updatedAt: now.toISOString(),
      mayDensity: extras.mayDensity,
      isRackManualOverride: extras.isRackManualOverride,
      rackTensionRows: extras.rackTensionRows,
      rackNote: extras.rackNote,
      tableExtras: {
        isTableManualOverride: extras.isTableManualOverride,
        lockedTableRows: extras.lockedTableRows,
        manualTableOverrides: extras.manualTableOverrides,
        tableSkipOverrides: extras.tableSkipOverrides,
        deletedStepKeys: extras.deletedStepKeys,
        insertedStepsAfter: extras.insertedStepsAfter,
      },
    };

    const isOverwrite = Boolean(existingMatch);
    onSavePattern(savedPattern, cleanNote);
    setSuccessMode(isOverwrite ? 'overwrite' : 'new');
    setTimeout(() => {
      setSuccessMode(null);
      onClose();
    }, 600);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1018]/80 backdrop-blur-xs p-3 wk-animate-fade"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-[#1D2432] border border-[#3D5A80]/70 rounded-2xl w-full max-w-md p-5 shadow-2xl space-y-4 text-xs wk-animate-sheet"
      >
        <div className="flex items-center justify-between pb-3 border-b border-[#324056]">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-[#98C1D9] shrink-0" />
            <h3 className="font-display text-base font-bold text-white">
              {isCreateNewMode ? 'Yeni Desen Olarak Kaydet' : 'Deseni Hesabıma Kaydet'}
            </h3>
            <span className="px-1.5 py-0.5 rounded bg-[#3D5A80]/60 border border-[#98C1D9]/40 font-mono text-[10px] font-bold text-[#E0FBFC]">
              v{nextVersionNumber}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="w-8 h-8 flex items-center justify-center text-[#A7B7CC] hover:text-white rounded-lg bg-[#293241] border border-[#3B4C66] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-[#A7B7CC] leading-relaxed">
          {isCreateNewMode
            ? 'Aktif desen mevcut kaydın üzerine yazılmadan kütüphaneye bağımsız yeni bir desen (v1) olarak eklenecektir.'
            : 'Bu desen yalnızca sizin hesabınıza özel olarak bulutta saklanır ve her kayıtta otomatik sürüm geçmişi (v1, v2...) oluşturulur.'}
        </p>

        {isEditingOtherOwner && existingMatch?.ownerEmail && (
          <div className="p-2.5 rounded-xl bg-[#3D5A80]/25 border border-[#98C1D9]/45 text-[#E0FBFC] text-xs">
            Süper Yönetici düzenlemesi: Bu desen <strong>{existingMatch.ownerEmail}</strong> hesabına aittir ve sahibi korunarak güncellenecektir.
          </div>
        )}

        {successMode ? (
          <div className="p-4 bg-emerald-950/60 border border-emerald-700/80 rounded-xl text-center space-y-1.5">
            <Check className="w-5 h-5 text-emerald-400 mx-auto" />
            <div className="text-xs font-bold text-white">
              {successMode === 'overwrite'
                ? `Yeni Sürüm Kaydedildi (v${nextVersionNumber})`
                : 'Desen Hesabınıza Eklendi (v1)'}
            </div>
          </div>
        ) : (
          <form onSubmit={handleSave} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-[#E2ECF5] mb-1.5">
                Desen Adı
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full h-10 bg-[#151B26] border border-[#3B4C66] rounded-lg px-3 text-xs text-white focus:outline-none focus:border-[#98C1D9]"
              />
            </div>

            {existingMatch && (
              <div className="flex items-start gap-2 p-2.5 rounded-xl bg-amber-950/50 border border-amber-600/60 text-amber-200 text-xs">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  Mevcut desen güncelleniyor — kaydedildiğinde <strong>v{nextVersionNumber}</strong> olarak kaydedilecek ve önceki sürüm geçmişte korunacaktır.
                </span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#E2ECF5] mb-1.5">
                  Kategori
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as PatternData['category'])}
                  className="w-full h-10 bg-[#151B26] border border-[#3B4C66] rounded-lg px-2.5 text-xs text-white focus:outline-none focus:border-[#98C1D9] cursor-pointer"
                >
                  <option value="Halı & Zemin">Halı &amp; Zemin</option>
                  <option value="Bukle & Havlı">Bukle &amp; Havlı</option>
                  <option value="Pelüş / Kadife">Pelüş / Kadife</option>
                  <option value="Rölyef & Jakar">Rölyef &amp; Jakar</option>
                  <option value="Otomotiv Halısı">Otomotiv Halısı</option>
                  <option value="Teknik">Teknik</option>
                  <option value="Geometrik">Geometrik</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#E2ECF5] mb-1.5">
                  Seviye
                </label>
                <select
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as PatternData['difficulty'])}
                  className="w-full h-10 bg-[#151B26] border border-[#3B4C66] rounded-lg px-2.5 text-xs text-white focus:outline-none focus:border-[#98C1D9] cursor-pointer"
                >
                  <option value="Kolay">Kolay</option>
                  <option value="Orta">Orta</option>
                  <option value="İleri">İleri</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#E2ECF5] mb-1.5">
                Açıklama / Not
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full h-10 bg-[#151B26] border border-[#3B4C66] rounded-lg px-3 text-xs text-white placeholder:text-[#7C90AA] focus:outline-none focus:border-[#98C1D9]"
                placeholder="Desen hakkında teknik not..."
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#E2ECF5] mb-1.5">
                Etiketler (Virgülle Ayırın)
              </label>
              <input
                type="text"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                className="w-full h-9 bg-[#151B26] border border-[#3B4C66] rounded-lg px-3 text-xs text-white placeholder:text-[#7C90AA] focus:outline-none focus:border-[#98C1D9]"
                placeholder="Örn: bukle, e22, otomotiv, 6-tarak"
              />
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-[#E2ECF5] mb-1.5">
                <GitBranch className="w-3.5 h-3.5 text-[#98C1D9]" />
                <span>Sürüm Notu (Opsiyonel)</span>
              </label>
              <input
                type="text"
                value={versionNote}
                onChange={(e) => setVersionNote(e.target.value)}
                maxLength={240}
                className="w-full h-10 bg-[#151B26] border border-[#3B4C66] rounded-lg px-3 text-xs text-white placeholder:text-[#7C90AA] focus:outline-none focus:border-[#98C1D9]"
                placeholder={`Örn: GB2 iğne adımı revize edildi (v${nextVersionNumber})`}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-3.5 bg-[#293241] border border-[#3B4C66] text-[#E2ECF5] rounded-lg text-xs font-semibold hover:bg-[#323E52] transition-colors cursor-pointer"
              >
                İptal
              </button>
              <button
                type="submit"
                className={`h-9 px-4 text-white rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer ${
                  existingMatch
                    ? 'bg-[#EE6C4D] hover:bg-[#F27D60]'
                    : 'bg-[#3D5A80] hover:bg-[#4A6C96] text-[#E0FBFC]'
                }`}
              >
                <BookmarkPlus className="w-3.5 h-3.5" />
                <span>
                  {existingMatch
                    ? `v${nextVersionNumber} Olarak Güncelle`
                    : 'Hesabıma Kaydet (v1)'}
                </span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
