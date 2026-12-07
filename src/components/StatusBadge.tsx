import { ServiceStatusCode } from '../types/fleet';

export const STATUS_META: Record<
  ServiceStatusCode,
  {
    label: string;
    boxClass: string;
    cardClass: string;
    barClass: string;
    textClass: string;
  }
> = {
  'Lewat Jadwal': {
    label: 'Lewat Jadwal',
    boxClass: 'bg-red-50 text-red-700 border border-red-200',
    cardClass: 'bg-red-50/70 hover:bg-red-100/80 border-red-200 text-red-800',
    barClass: 'bg-red-600',
    textClass: 'text-red-700',
  },
  Segera: {
    label: 'Segera',
    boxClass: 'bg-orange-50 text-orange-700 border border-orange-200',
    cardClass:
      'bg-orange-50/70 hover:bg-orange-100/80 border-orange-200 text-orange-800',
    barClass: 'bg-orange-500',
    textClass: 'text-orange-700',
  },
  Waspada: {
    label: 'Waspada',
    boxClass: 'bg-amber-50 text-amber-800 border border-amber-300',
    cardClass:
      'bg-amber-50/80 hover:bg-amber-100/80 border-amber-300 text-amber-900',
    barClass: 'bg-amber-600',
    textClass: 'text-amber-800',
  },
  Aman: {
    label: 'Aman',
    boxClass: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
    cardClass:
      'bg-emerald-50/70 hover:bg-emerald-100/80 border-emerald-200 text-emerald-800',
    barClass: 'bg-emerald-600',
    textClass: 'text-emerald-700',
  },
  'Belum Diisi': {
    label: 'Belum Diisi',
    boxClass: 'bg-slate-100 text-slate-600 border border-slate-200',
    cardClass:
      'bg-slate-100/80 hover:bg-slate-200/70 border-slate-200 text-slate-700',
    barClass: 'bg-slate-400',
    textClass: 'text-slate-600',
  },
  'Air Biasa': {
    label: 'Air Biasa',
    boxClass: 'bg-sky-50 text-sky-700 border border-sky-200',
    cardClass:
      'bg-sky-50/70 hover:bg-sky-100/80 border-sky-200 text-sky-800',
    barClass: 'bg-sky-600',
    textClass: 'text-sky-700',
  },
  'Cek Data': {
    label: 'Cek Data',
    boxClass: 'bg-purple-50 text-purple-700 border border-purple-200',
    cardClass:
      'bg-purple-50/70 hover:bg-purple-100/80 border-purple-200 text-purple-800',
    barClass: 'bg-purple-600',
    textClass: 'text-purple-700',
  },
  'Kendala < 12 Bln': {
    label: 'Kendala < 12 Bln',
    boxClass: 'bg-red-50 text-red-700 border border-red-200',
    cardClass:
      'bg-red-50/70 hover:bg-red-100/80 border-red-200 text-red-800',
    barClass: 'bg-red-600',
    textClass: 'text-red-700',
  },
};

export function StatusBadge({
  status,
  compact = false,
}: {
  status: ServiceStatusCode;
  compact?: boolean;
}) {
  const meta = STATUS_META[status];
  return (
    <span
      className={`inline-flex items-center font-semibold rounded-full whitespace-nowrap shrink-0 ${
        compact ? 'px-2.5 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
      } ${meta.boxClass}`}
    >
      {meta.label}
    </span>
  );
}
