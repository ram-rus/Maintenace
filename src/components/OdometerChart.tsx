import { OdometerLog } from '../types/fleet';
import { formatKm, formatTanggalId } from '../utils/statusEngine';

export function OdometerChart({
  logs,
  avgKmPerDay,
  avgKmIsDefault,
}: {
  logs: OdometerLog[];
  avgKmPerDay: number;
  avgKmIsDefault: boolean;
}) {
  const sorted = [...logs]
    .filter((l) => !l.isDeleted)
    .sort((a, b) => a.tanggal.localeCompare(b.tanggal));

  if (sorted.length === 0) {
    return (
      <div className="border border-slate-200 rounded-xl bg-slate-50/60 p-6 text-center">
        <p className="text-sm text-slate-500">
          Belum ada riwayat pembacaan odometer untuk unit ini.
        </p>
      </div>
    );
  }

  const width = 640;
  const height = 210;
  const padLeft = 64;
  const padRight = 24;
  const padTop = 20;
  const padBottom = 34;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const kms = sorted.map((l) => l.km);
  const minKm = Math.min(...kms);
  const maxKm = Math.max(...kms);
  const rangeKm = Math.max(100, maxKm - minKm);
  const yMin = Math.max(0, minKm - rangeKm * 0.1);
  const yMax = maxKm + rangeKm * 0.1;

  const getX = (idx: number) => {
    if (sorted.length === 1) return padLeft + innerW / 2;
    return padLeft + (idx / (sorted.length - 1)) * innerW;
  };

  const getY = (km: number) => {
    const ratio = (km - yMin) / Math.max(1, yMax - yMin);
    return padTop + innerH - ratio * innerH;
  };

  const points = sorted.map((l, i) => ({
    x: getX(i),
    y: getY(l.km),
    log: l,
  }));

  const polyline = points.map((p) => `${p.x},${p.y}`).join(' ');
  const areaPath =
    points.length > 1
      ? `M ${points[0].x},${padTop + innerH} L ${points
          .map((p) => `${p.x},${p.y}`)
          .join(' L ')} L ${points[points.length - 1].x},${padTop + innerH} Z`
      : '';

  const yTicks = [yMin, (yMin + yMax) / 2, yMax];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <span>
          Rata-rata pemakaian:{' '}
          <strong className="font-mono-tabular text-slate-900">
            {avgKmPerDay.toLocaleString('id-ID')} km/hari
          </strong>{' '}
          {avgKmIsDefault ? '(nilai default pengaturan)' : '(dihitung dari riwayat)'}
        </span>
        <span className="font-mono-tabular text-slate-500">
          {sorted.length} catatan pembacaan
        </span>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full min-w-[340px] h-52 select-none"
          role="img"
          aria-label="Grafik perkembangan odometer unit"
        >
          <defs>
            <linearGradient id="odoAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1d4ed8" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#1d4ed8" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {yTicks.map((tick, idx) => {
            const y = getY(tick);
            return (
              <g key={idx}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#e2e8f0"
                  strokeDasharray="3 3"
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-500 text-[10px]"
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  {Math.round(tick).toLocaleString('id-ID')}
                </text>
              </g>
            );
          })}

          {areaPath && <path d={areaPath} fill="url(#odoAreaGrad)" />}

          {points.length > 1 && (
            <polyline
              fill="none"
              stroke="#1d4ed8"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={polyline}
            />
          )}

          {points.map((pt, i) => (
            <g key={pt.log.id}>
              <circle
                cx={pt.x}
                cy={pt.y}
                r="4.5"
                fill="#ffffff"
                stroke="#1d4ed8"
                strokeWidth="2.5"
              >
                <title>{`${formatTanggalId(pt.log.tanggal)}: ${formatKm(pt.log.km)}`}</title>
              </circle>
              {(i === 0 || i === points.length - 1 || points.length <= 5) && (
                <text
                  x={pt.x}
                  y={height - 10}
                  textAnchor={
                    i === 0 && points.length > 1
                      ? 'start'
                      : i === points.length - 1 && points.length > 1
                        ? 'end'
                        : 'middle'
                  }
                  className="fill-slate-500 text-[10px]"
                >
                  {formatTanggalId(pt.log.tanggal)}
                </text>
              )}
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
}
