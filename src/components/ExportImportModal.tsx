import React, { useState } from 'react';
import { PatternData } from '../types';
import { X, FileJson, FileSpreadsheet, Check, AlertCircle } from 'lucide-react';
import { logActivityEvent } from '../services/loggingService';

interface ExportImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode: 'export' | 'import';
  currentPattern: PatternData;
  onImportPattern: (pattern: PatternData) => void;
  userEmail?: string;
}

export const ExportImportModal: React.FC<ExportImportModalProps> = ({
  isOpen,
  onClose,
  mode,
  currentPattern,
  onImportPattern,
  userEmail,
}) => {
  const [importJsonText, setImportJsonText] = useState('');
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  if (!isOpen) return null;

  const exportJson = () => {
    const exportPayload = {
      ...currentPattern,
      exportedBy: userEmail || 'misafir',
      exportedAt: new Date().toISOString(),
    };
    const dataStr =
      'data:text/json;charset=utf-8,' +
      encodeURIComponent(JSON.stringify(exportPayload, null, 2));
    const dlAnchor = document.createElement('a');
    dlAnchor.setAttribute('href', dataStr);
    dlAnchor.setAttribute(
      'download',
      `${currentPattern.title.toLowerCase().replace(/\s+/g, '_')}_profil.json`
    );
    document.body.appendChild(dlAnchor);
    dlAnchor.click();
    dlAnchor.remove();
    logActivityEvent({
      type: 'pattern_exported',
      actionTitle: 'Desen Dışa Aktarıldı (JSON)',
      details: `${currentPattern.rows.length} kurs JSON profili indirildi`,
      patternId: currentPattern.id,
      patternTitle: currentPattern.title,
    }).catch(() => {});
  };

  const exportCsv = () => {
    const accountLine = `# Hesap: ${userEmail || '-'}\r\n# Desen: ${currentPattern.title}\r\n`;
    let csvContent =
      'data:text/csv;charset=utf-8,' +
      encodeURIComponent(
        accountLine +
          'Course,GB1,GB2,GB3,GB4,GB5,GB6\r\n' +
          currentPattern.rows
            .map((r) => `${r.courseIndex},${r.GB1},${r.GB2},${r.GB3},${r.GB4},${r.GB5},${r.GB6}`)
            .join('\r\n')
      );
    const dlAnchor = document.createElement('a');
    dlAnchor.setAttribute('href', csvContent);
    dlAnchor.setAttribute(
      'download',
      `${currentPattern.title.toLowerCase().replace(/\s+/g, '_')}_tablo.csv`
    );
    document.body.appendChild(dlAnchor);
    dlAnchor.click();
    dlAnchor.remove();
    logActivityEvent({
      type: 'pattern_exported',
      actionTitle: 'Desen Dışa Aktarıldı (CSV)',
      details: `${currentPattern.rows.length} kurs hareket tablosu CSV indirildi`,
      patternId: currentPattern.id,
      patternTitle: currentPattern.title,
    }).catch(() => {});
  };

  const handleImportJson = () => {
    setStatusMessage(null);
    try {
      if (!importJsonText.trim()) {
        setStatusMessage({
          type: 'error',
          text: 'JSON verisini yapıştırın.',
        });
        return;
      }
      const parsed = JSON.parse(importJsonText);
      if (parsed.id && parsed.title && parsed.rows) {
        onImportPattern(parsed);
        setStatusMessage({
          type: 'success',
          text: 'Desen yüklendi.',
        });
        setTimeout(() => {
          onClose();
        }, 600);
      } else {
        setStatusMessage({
          type: 'error',
          text: 'Geçersiz JSON formatı.',
        });
      }
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text: 'Hata: ' + err.message,
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1018]/80 backdrop-blur-xs p-3 wk-animate-fade"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-[#1D2432] border border-[#3D5A80]/70 rounded-2xl w-full max-w-md p-5 shadow-2xl space-y-4 wk-animate-sheet"
      >
        <div className="flex items-center justify-between pb-3 border-b border-[#324056]">
          <h3 className="font-display text-base font-bold text-white">
            {mode === 'export' ? 'Dosya İndir' : 'Dosya Yükle (JSON)'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="w-8 h-8 flex items-center justify-center text-[#A7B7CC] hover:text-white rounded-lg bg-[#293241] border border-[#3B4C66] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {statusMessage && (
          <div
            className={`p-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 border ${
              statusMessage.type === 'success'
                ? 'bg-emerald-950/70 border-emerald-700/80 text-emerald-200'
                : 'bg-rose-950/70 border-rose-700/80 text-rose-200'
            }`}
          >
            {statusMessage.type === 'success' ? (
              <Check className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{statusMessage.text}</span>
          </div>
        )}

        {mode === 'export' ? (
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={exportJson}
              className="flex flex-col items-center justify-center gap-2 p-4 bg-[#293241] hover:bg-[#323E52] border border-[#3B4C66] rounded-xl text-[#E0FBFC] font-semibold text-xs transition-colors cursor-pointer"
            >
              <FileJson className="w-5 h-5 text-[#98C1D9]" />
              <span>JSON Profili İndir</span>
            </button>

            <button
              type="button"
              onClick={exportCsv}
              className="flex flex-col items-center justify-center gap-2 p-4 bg-[#293241] hover:bg-[#323E52] border border-[#3B4C66] rounded-xl text-emerald-200 font-semibold text-xs transition-colors cursor-pointer"
            >
              <FileSpreadsheet className="w-5 h-5 text-emerald-400" />
              <span>CSV Tablosu İndir</span>
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <textarea
              value={importJsonText}
              onChange={(e) => setImportJsonText(e.target.value)}
              placeholder="JSON verisini yapıştırın..."
              className="w-full h-36 bg-[#151B26] border border-[#3B4C66] rounded-xl p-3 text-xs font-mono text-white placeholder:text-[#7C90AA] focus:outline-none focus:border-[#98C1D9]"
            />

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-3.5 bg-[#293241] border border-[#3B4C66] text-[#E2ECF5] rounded-lg text-xs font-semibold hover:bg-[#323E52] transition-colors cursor-pointer"
              >
                İptal
              </button>
              <button
                type="button"
                onClick={handleImportJson}
                className="h-9 px-4 bg-[#EE6C4D] hover:bg-[#F27D60] text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer"
              >
                Deseni Yükle
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
