import React, { useEffect, useState } from 'react';
import { GuideBarId, PatternData, PatternVersionEntry } from '../types';
import {
  fetchPatternVersions,
  PatternSyncUserContext,
  restorePatternVersion,
} from '../services/patternSyncService';
import {
  History,
  X,
  RotateCcw,
  Loader2,
  Eye,
  Clock,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';

interface PatternVersionHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  pattern: PatternData | null;
  userCtx: PatternSyncUserContext | null;
  canRestore: boolean;
  onOpenPreview: (snapshot: PatternData) => void;
  onRestored: (restoredPattern: PatternData) => void;
}

const GUIDE_BAR_IDS: GuideBarId[] = ['GB1', 'GB2', 'GB3', 'GB4', 'GB5', 'GB6'];

function formatDateTimeTr(iso?: string): string {
  if (!iso) return 'Bilinmiyor';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('tr-TR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const PatternVersionHistoryModal: React.FC<PatternVersionHistoryModalProps> = ({
  isOpen,
  onClose,
  pattern,
  userCtx,
  canRestore,
  onOpenPreview,
  onRestored,
}) => {
  const [versions, setVersions] = useState<PatternVersionEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !pattern?.id) return;
    let cancelled = false;
    setLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    fetchPatternVersions(pattern.id)
      .then((list) => {
        if (cancelled) return;
        if (list.length === 0) {
          // Synthesize current v1 fallback if pattern predated subcollection
          setVersions([
            {
              id: 'current_snapshot',
              patternId: pattern.id,
              version: pattern.version || 1,
              note: pattern.versionNote || 'Aktif sürüm',
              savedAt: pattern.updatedAt || pattern.createdAt || new Date().toISOString(),
              savedByUid: pattern.ownerUid || userCtx?.uid || '',
              savedByEmail: pattern.ownerEmail || userCtx?.email || '',
              snapshot: pattern,
            },
          ]);
        } else {
          setVersions(list);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMsg(
            err instanceof Error ? err.message : 'Sürüm geçmişi yüklenemedi.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, pattern?.id]);

  if (!isOpen || !pattern) return null;

  const handleRestore = async (entry: PatternVersionEntry) => {
    if (!userCtx || !canRestore) return;
    setRestoringId(entry.id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const restored = await restorePatternVersion(pattern.id, entry, userCtx);
      setSuccessMsg(`v${entry.version} sürümü v${restored.version} olarak geri yüklendi.`);
      onRestored(restored);
      const updated = await fetchPatternVersions(pattern.id);
      if (updated.length > 0) setVersions(updated);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Sürüm geri yüklenirken hata oluştu.'
      );
    } finally {
      setRestoringId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1018]/80 backdrop-blur-xs p-3 wk-animate-fade"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-[#1D2432] border border-[#324056] rounded-2xl w-full max-w-2xl max-h-[85vh] flex flex-col shadow-2xl text-xs wk-animate-sheet overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#253042] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#293241] border border-[#324056] flex items-center justify-center shrink-0">
              <History className="w-4 h-4 text-[#98C1D9]" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-base font-bold text-[#F1F5F9] truncate">
                Desen Sürüm Geçmişi · {pattern.title}
              </h3>
              <p className="text-[11px] text-[#A7B7CC] truncate">
                Aktif Sürüm: v{pattern.version || 1}
                {pattern.ownerEmail ? ` · Sahip: ${pattern.ownerEmail}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="w-8 h-8 flex items-center justify-center text-[#A7B7CC] hover:text-white rounded-lg bg-[#293241] border border-[#324056] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-3 flex-1">
          {errorMsg && (
            <div className="p-3 rounded-lg bg-rose-950/60 border border-rose-700 text-rose-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3 rounded-lg bg-emerald-950/60 border border-emerald-700 text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-[#A7B7CC]">
              <Loader2 className="w-5 h-5 animate-spin text-[#98C1D9]" />
              <span>Sürüm geçmişi yükleniyor...</span>
            </div>
          ) : versions.length === 0 ? (
            <div className="py-10 text-center text-[#A7B7CC] bg-[#151B26] border border-[#324056] rounded-xl">
              Bu desen için henüz kayıtlı sürüm bulunmuyor.
            </div>
          ) : (
            <div className="space-y-2.5">
              {versions.map((entry, idx) => {
                const isLatest = idx === 0 && entry.version === (pattern.version || entry.version);
                const activeBars = GUIDE_BAR_IDS.filter(
                  (gb) => entry.snapshot?.guideBars?.[gb]?.active
                );
                const courses = entry.snapshot?.rows?.length || 0;
                const isSynthetic = entry.id === 'current_snapshot';

                return (
                  <div
                    key={entry.id}
                    className={`p-3.5 rounded-xl border transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      isLatest
                        ? 'bg-[#293241]/70 border-[#98C1D9]/60'
                        : 'bg-[#151B26] border-[#324056]'
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-[#3D5A80] text-[#E0FBFC] font-mono font-bold text-[11px]">
                          v{entry.version}
                        </span>
                        {isLatest && (
                          <span className="px-2 py-0.5 rounded bg-emerald-950/70 border border-emerald-700/70 text-emerald-300 font-semibold text-[10px]">
                            Güncel
                          </span>
                        )}
                        <span className="font-semibold text-[#F1F5F9] truncate">
                          {entry.note || `Sürüm v${entry.version}`}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#A7B7CC] font-mono tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3 text-[#7C90AA]" />
                          {formatDateTimeTr(entry.savedAt)}
                        </span>
                        <span className="text-[#4F617B]">·</span>
                        <span>{courses} Kurs</span>
                        <span className="text-[#4F617B]">·</span>
                        <span>{activeBars.length} Tarak</span>
                        {entry.savedByEmail && (
                          <>
                            <span className="text-[#4F617B]">·</span>
                            <span className="truncate max-w-[180px]">{entry.savedByEmail}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onOpenPreview(entry.snapshot);
                          onClose();
                        }}
                        className="h-8 px-2.5 rounded-lg bg-[#293241] hover:bg-[#323E52] border border-[#324056] text-[#F1F5F9] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5 text-[#98C1D9]" />
                        <span>Aç</span>
                      </button>
                      {canRestore && !isSynthetic && !isLatest && (
                        <button
                          type="button"
                          disabled={restoringId === entry.id}
                          onClick={() => handleRestore(entry)}
                          className="h-8 px-3 rounded-lg bg-[#EE6C4D] hover:bg-[#F27D60] disabled:opacity-60 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          {restoringId === entry.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <RotateCcw className="w-3.5 h-3.5" />
                          )}
                          <span>Bu Sürüme Dön</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
