import React, { useState, useMemo, useEffect } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
  BarChart,
  Bar,
  Cell,
} from 'recharts';
import { PatternData, GuideBarId, MachineProfile } from '../types';
import {
  Zap,
  Gauge,
  ChevronDown,
  ChevronUp,
  TrendingUp,
  ShieldAlert,
} from 'lucide-react';

interface FabricTensionChartProps {
  pattern: PatternData;
  onChangeMachineRpm?: (newRpm: number) => void;
  onChangeMachine?: (machine: MachineProfile) => void;
}

export const FabricTensionChart: React.FC<FabricTensionChartProps> = ({
  pattern,
  onChangeMachineRpm,
  onChangeMachine,
}) => {
  const [isExpanded, setIsExpanded] = useState(true);
  const [activeTab, setActiveTab] = useState<'course' | 'speed' | 'bars'>('course');
  const [selectedBar, setSelectedBar] = useState<GuideBarId | 'ALL'>('ALL');
  const [customRpm, setCustomRpm] = useState<number>(pattern.machine?.rpm || 600);

  useEffect(() => {
    if (pattern.machine?.rpm) {
      setCustomRpm(pattern.machine.rpm);
    }
  }, [pattern.machine?.rpm]);

  const currentRpm = customRpm;
  const rows = pattern.rows || [];
  const guideBars = pattern.guideBars || {};

  const activeGbIds = useMemo(
    () =>
      (['GB1', 'GB2', 'GB3', 'GB4', 'GB5', 'GB6'] as GuideBarId[]).filter(
        (id) => guideBars[id]?.active
      ),
    [guideBars]
  );

  const tensionData = useMemo(() => {
    if (rows.length === 0) return [];

    const data: Array<{
      courseLabel: string;
      courseIndex: number;
      totalTension: number;
      avgTension: number;
      safeLimit: number;
      [key: string]: any;
    }> = [];

    const safeLimitThreshold = 35 + (currentRpm / 1000) * 15;

    rows.forEach((row, rIdx) => {
      const prevRow = rows[rIdx === 0 ? rows.length - 1 : rIdx - 1];
      let sumTension = 0;
      const courseItem: any = {
        courseLabel: `K${row.courseIndex}`,
        courseIndex: row.courseIndex,
        safeLimit: Number(safeLimitThreshold.toFixed(1)),
      };

      activeGbIds.forEach((gbId) => {
        const gb = guideBars[gbId];
        const baseTension = gb?.tension || 16;
        const dtex = gb?.dtex || 167;
        const currentPos = row[gbId] || 0;
        const prevPos = prevRow[gbId] || 0;
        const jumpDelta = Math.abs(currentPos - prevPos);

        const jumpFactor = 1 + 0.15 * Math.pow(jumpDelta, 1.4);
        const speedFactor = 1 + 0.5 * Math.pow(currentRpm / 600, 1.2);
        const dtexFactor = 1 + dtex / 2000;

        const finalGbTension = Number((baseTension * jumpFactor * speedFactor * dtexFactor).toFixed(1));
        courseItem[gbId] = finalGbTension;
        sumTension += finalGbTension;
      });

      courseItem.totalTension = Number(sumTension.toFixed(1));
      courseItem.avgTension = Number((sumTension / Math.max(1, activeGbIds.length)).toFixed(1));
      data.push(courseItem);
    });

    return data;
  }, [rows, guideBars, activeGbIds, currentRpm]);

  const metrics = useMemo(() => {
    if (tensionData.length === 0) {
      return {
        peakTension: 0,
        peakCourse: 0,
        avgTension: 0,
        riskLevel: 'Güvenli',
        riskColor: 'text-emerald-400',
      };
    }

    let maxT = 0;
    let peakC = 1;
    let sumT = 0;
    let exceedCnt = 0;
    const safeLimit = tensionData[0]?.safeLimit || 45;

    tensionData.forEach((d) => {
      if (d.totalTension > maxT) {
        maxT = d.totalTension;
        peakC = d.courseIndex;
      }
      sumT += d.totalTension;
      if (d.totalTension > safeLimit) exceedCnt++;
    });

    const avgT = sumT / tensionData.length;
    let riskLevel = 'Güvenli';
    let riskColor = 'text-emerald-400';

    if (exceedCnt > 0 || maxT > safeLimit * 1.2) {
      riskLevel = 'Yüksek Gerilim';
      riskColor = 'text-rose-400';
    } else if (maxT > safeLimit * 0.9) {
      riskLevel = 'Sınıra Yakın';
      riskColor = 'text-amber-400';
    }

    return {
      peakTension: Number(maxT.toFixed(1)),
      peakCourse: peakC,
      avgTension: Number(avgT.toFixed(1)),
      riskLevel,
      riskColor,
    };
  }, [tensionData]);

  const speedSensitivityData = useMemo(() => {
    if (rows.length === 0) return [];
    const speeds = [200, 400, 600, 800, 1000, 1200, 1400];

    return speeds.map((rpmVal) => {
      let sumTot = 0;
      rows.forEach((row, rIdx) => {
        const prevRow = rows[rIdx === 0 ? rows.length - 1 : rIdx - 1];
        activeGbIds.forEach((gbId) => {
          const gb = guideBars[gbId];
          const baseT = gb?.tension || 16;
          const dtex = gb?.dtex || 167;
          const jumpDelta = Math.abs((row[gbId] || 0) - (prevRow[gbId] || 0));

          const jumpFactor = 1 + 0.15 * Math.pow(jumpDelta, 1.4);
          const speedFactor = 1 + 0.5 * Math.pow(rpmVal / 600, 1.2);
          const dtexFactor = 1 + dtex / 2000;

          sumTot += baseT * jumpFactor * speedFactor * dtexFactor;
        });
      });

      const avgT = sumTot / (rows.length * Math.max(1, activeGbIds.length));
      const safeLim = 35 + (rpmVal / 1000) * 15;

      return {
        rpm: `${rpmVal}`,
        avgTension: Number(avgT.toFixed(1)),
        safeLimit: Number(safeLim.toFixed(1)),
        isCurrent: Math.abs(rpmVal - currentRpm) <= 100,
      };
    });
  }, [rows, guideBars, activeGbIds, currentRpm]);

  const barContributionData = useMemo(() => {
    if (tensionData.length === 0) return [];
    return activeGbIds.map((gbId) => {
      const gb = guideBars[gbId];
      let sumGb = 0;
      let maxGb = 0;
      tensionData.forEach((d) => {
        const val = d[gbId] || 0;
        sumGb += val;
        if (val > maxGb) maxGb = val;
      });
      return {
        name: gbId,
        avgTension: Number((sumGb / tensionData.length).toFixed(1)),
        peakTension: Number(maxGb.toFixed(1)),
        color: gb?.color || '#3b82f6',
      };
    });
  }, [tensionData, activeGbIds, guideBars]);

  const handleRpmChange = (newRpm: number) => {
    const clamped = Math.max(100, Math.min(1800, newRpm));
    setCustomRpm(clamped);
    if (onChangeMachineRpm) onChangeMachineRpm(clamped);
    if (onChangeMachine && pattern.machine) {
      onChangeMachine({
        ...pattern.machine,
        rpm: clamped,
      });
    }
  };

  return (
    <section className="bg-[#1D2432] border border-[#324056] rounded-xl p-3.5 space-y-3">
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#253042]">
        <h2 className="text-sm font-bold text-[#F1F5F9]">Gerilim Analizi &amp; Devir Duyarlılığı</h2>

        <button
          type="button"
          onClick={() => setIsExpanded((prev) => !prev)}
          className="px-2.5 py-1.5 bg-[#151B26] hover:bg-[#293241] text-[#A7B7CC] hover:text-white rounded-lg text-xs font-semibold transition-colors flex items-center gap-1 cursor-pointer border border-[#324056]"
        >
          <span>{isExpanded ? 'Gizle' : 'Göster'}</span>
          {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {isExpanded && (
        <div className="space-y-3">
          {/* Quick KPI + RPM Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <div className="bg-[#151B26] p-3 rounded-lg border border-[#253042] space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-[#A7B7CC] flex items-center gap-1">
                  <Gauge className="w-3.5 h-3.5 text-[#98C1D9] shrink-0" />
                  <span>Hız</span>
                </span>
                <span className="text-xs font-bold text-[#E0FBFC] font-mono tabular-nums">
                  {currentRpm} RPM
                </span>
              </div>
              <input
                type="range"
                min={100}
                max={1500}
                step={50}
                value={currentRpm}
                onChange={(e) => handleRpmChange(parseInt(e.target.value, 10))}
                aria-label="Makine hızı RPM"
                className="w-full h-2 bg-[#293241] rounded-lg appearance-none cursor-pointer accent-[#98C1D9]"
              />
            </div>

            <div className="bg-[#151B26] p-3 rounded-lg border border-[#253042]">
              <span className="text-[11px] text-[#A7B7CC] flex items-center gap-1">
                <Zap className="w-3.5 h-3.5 text-[#EE6C4D] shrink-0" />
                <span>Pik Yük</span>
              </span>
              <div className="flex items-baseline gap-1.5 mt-1">
                <strong className="text-sm font-bold text-[#F1F5F9] font-mono tabular-nums">
                  {metrics.peakTension} cN
                </strong>
                <span className="text-[11px] text-[#7C90AA] font-mono">
                  (K{metrics.peakCourse})
                </span>
              </div>
            </div>

            <div className="bg-[#151B26] p-3 rounded-lg border border-[#253042]">
              <span className="text-[11px] text-[#A7B7CC] flex items-center gap-1">
                <TrendingUp className="w-3.5 h-3.5 text-[#98C1D9] shrink-0" />
                <span>Ortalama</span>
              </span>
              <strong className="text-sm font-bold text-[#E0FBFC] font-mono tabular-nums block mt-1">
                {metrics.avgTension} cN
              </strong>
            </div>

            <div className="bg-[#151B26] p-3 rounded-lg border border-[#253042]">
              <span className="text-[11px] text-[#A7B7CC] flex items-center gap-1">
                <ShieldAlert className="w-3.5 h-3.5 text-[#EE6C4D] shrink-0" />
                <span>Durum</span>
              </span>
              <span className={`text-xs font-bold ${metrics.riskColor} block mt-1.5 truncate`}>
                {metrics.riskLevel}
              </span>
            </div>
          </div>

          {/* Chart Tabs & Bar Filter */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-[#151B26] p-1.5 rounded-lg border border-[#324056]">
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
              {[
                { id: 'course' as const, label: 'Kurs Eğrisi' },
                { id: 'speed' as const, label: 'Devir (RPM)' },
                { id: 'bars' as const, label: 'Tarak Yükü' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`px-3 py-1.5 min-h-[34px] rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activeTab === t.id
                      ? 'bg-[#3D5A80] text-[#E0FBFC]'
                      : 'text-[#A7B7CC] hover:text-white hover:bg-[#293241]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {activeTab === 'course' && (
              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar text-xs">
                <button
                  type="button"
                  onClick={() => setSelectedBar('ALL')}
                  className={`px-2.5 py-1 min-h-[30px] rounded text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedBar === 'ALL'
                      ? 'bg-[#293241] text-[#E0FBFC] border border-[#324056]'
                      : 'text-[#A7B7CC] hover:text-white'
                  }`}
                >
                  Tümü
                </button>
                {activeGbIds.map((gbId) => {
                  const gb = guideBars[gbId];
                  return (
                    <button
                      key={gbId}
                      type="button"
                      onClick={() => setSelectedBar(gbId)}
                      className={`px-2 py-1 min-h-[30px] rounded text-[11px] font-mono font-bold whitespace-nowrap shrink-0 cursor-pointer transition-opacity ${
                        selectedBar === gbId ? 'ring-1 ring-[#E0FBFC] opacity-100' : 'opacity-70 hover:opacity-100'
                      }`}
                      style={{
                        backgroundColor: `${gb?.color || '#3D5A80'}2a`,
                        color: gb?.color || '#98C1D9',
                      }}
                    >
                      {gbId}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Chart */}
          <div className="bg-[#10151F] border border-[#253042] rounded-xl p-2.5 sm:p-3.5 h-64 sm:h-80 w-full">
            {activeTab === 'course' && (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={tensionData} margin={{ top: 10, right: 12, left: -14, bottom: 0 }}>
                  <defs>
                    <linearGradient id="colorTotal" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#98C1D9" stopOpacity={0.32} />
                      <stop offset="95%" stopColor="#3D5A80" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#253042" />
                  <XAxis dataKey="courseLabel" stroke="#7C90AA" tick={{ fill: '#A7B7CC', fontSize: 10 }} />
                  <YAxis stroke="#7C90AA" tick={{ fill: '#A7B7CC', fontSize: 10 }} unit=" cN" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#1D2432',
                      borderColor: '#324056',
                      borderRadius: '8px',
                      fontSize: '11px',
                      color: '#F1F5F9',
                    }}
                    formatter={(value: any, name: any) => [`${value} cN`, name]}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '4px' }} />

                  <ReferenceLine
                    y={tensionData[0]?.safeLimit || 45}
                    label={{
                      value: `Limit (${tensionData[0]?.safeLimit || 45} cN)`,
                      fill: '#EE6C4D',
                      fontSize: 10,
                      position: 'top',
                    }}
                    stroke="#EE6C4D"
                    strokeDasharray="4 4"
                    strokeWidth={1.5}
                  />

                  {selectedBar === 'ALL' ? (
                    <>
                      <Area
                        type="monotone"
                        dataKey="totalTension"
                        name="Toplam"
                        stroke="#98C1D9"
                        fillOpacity={1}
                        fill="url(#colorTotal)"
                        strokeWidth={2}
                      />
                      {activeGbIds.map((gbId) => (
                        <Line
                          key={gbId}
                          type="monotone"
                          dataKey={gbId}
                          name={gbId}
                          stroke={guideBars[gbId]?.color || '#98C1D9'}
                          strokeWidth={1.5}
                          dot={false}
                        />
                      ))}
                    </>
                  ) : (
                    <Line
                      type="monotone"
                      dataKey={selectedBar}
                      name={selectedBar}
                      stroke={guideBars[selectedBar]?.color || '#98C1D9'}
                      strokeWidth={2.5}
                      dot={{ r: 3, fill: guideBars[selectedBar]?.color || '#98C1D9' }}
                    />
                  )}
                </ComposedChart>
              </ResponsiveContainer>
            )}

            {activeTab === 'speed' && (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={speedSensitivityData} margin={{ top: 10, right: 12, left: -14, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#253042" />
                  <XAxis dataKey="rpm" stroke="#7C90AA" tick={{ fill: '#A7B7CC', fontSize: 10 }} />
                  <YAxis stroke="#7C90AA" tick={{ fill: '#A7B7CC', fontSize: 10 }} unit=" cN" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#1D2432',
                      borderColor: '#324056',
                      borderRadius: '8px',
                      fontSize: '11px',
                      color: '#F1F5F9',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '4px' }} />
                  <Bar dataKey="avgTension" name="Ortalama (cN)" radius={[4, 4, 0, 0]}>
                    {speedSensitivityData.map((entry, index) => (
                      <Cell
                        key={`cell-${index}`}
                        fill={
                          entry.isCurrent
                            ? '#98C1D9'
                            : entry.avgTension > entry.safeLimit
                            ? '#EE6C4D'
                            : '#3D5A80'
                        }
                      />
                    ))}
                  </Bar>
                  <Line
                    type="monotone"
                    dataKey="safeLimit"
                    name="Limit"
                    stroke="#EE6C4D"
                    strokeWidth={2}
                    strokeDasharray="4 4"
                  />
                </BarChart>
              </ResponsiveContainer>
            )}

            {activeTab === 'bars' && (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={barContributionData} margin={{ top: 10, right: 12, left: -14, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#253042" />
                  <XAxis dataKey="name" stroke="#7C90AA" tick={{ fill: '#A7B7CC', fontSize: 10 }} />
                  <YAxis stroke="#7C90AA" tick={{ fill: '#A7B7CC', fontSize: 10 }} unit=" cN" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#1D2432',
                      borderColor: '#324056',
                      borderRadius: '8px',
                      fontSize: '11px',
                      color: '#F1F5F9',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '4px' }} />
                  <Bar dataKey="avgTension" name="Ortalama (cN)" radius={[4, 4, 0, 0]}>
                    {barContributionData.map((entry, index) => (
                      <Cell key={`cell-bar-${index}`} fill={entry.color} />
                    ))}
                  </Bar>
                  <Bar dataKey="peakTension" name="Pik (cN)" fill="#EE6C4D" radius={[4, 4, 0, 0]} opacity={0.8} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
