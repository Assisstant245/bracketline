import { Link } from 'react-router-dom';
import { ArrowUpRight, CalendarDays, Trophy } from 'lucide-react';
import { Avatar, StatusBadge, cx } from './ui';
import { fmtDate, sportMeta, sportName } from '../lib/format';

/* soft colour wash per sport, so cards are still easy to tell apart on a dark page */
const GLOW = {
  football: 'rgb(16 185 129 / .35)', cricket: 'rgb(14 165 233 / .35)', basketball: 'rgb(249 115 22 / .4)', tennis: 'rgb(163 230 53 / .3)',
  badminton: 'rgb(45 212 191 / .3)', pubg: 'rgb(217 119 6 / .35)', valorant: 'rgb(244 63 94 / .4)', cs2: 'rgb(56 189 248 / .3)',
  dota2: 'rgb(239 68 68 / .4)', volleyball: 'rgb(250 204 21 / .3)', table_tennis: 'rgb(244 114 182 / .3)', custom: 'rgb(255 59 36 / .35)',
};
const pad = n => String(n).padStart(2, '0');

/** Tournament poster card: big title, sport watermark, capacity as a number and a segmented bar. */
export default function TournamentCard({ t, to }) {
  const full = t.participantCount >= t.maxParticipants;
  const segs = Math.min(12, t.maxParticipants);
  const filled = Math.round((t.participantCount / t.maxParticipants) * segs);
  const unit = t.participantType === 'individual' ? 'players' : 'teams';
  return (
    <Link to={to} className="group lift animate-fade-up relative flex min-h-[19rem] flex-col overflow-hidden rounded-3xl border border-line bg-white p-5">
      {t.bannerUrl && <img src={t.bannerUrl} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover opacity-25 transition duration-700 group-hover:scale-105" />}
      <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: `radial-gradient(260px 200px at 0% 0%, ${GLOW[t.sport] || GLOW.custom}, transparent 70%)` }} />
      <span aria-hidden className="pointer-events-none absolute -bottom-6 -right-4 select-none text-[9rem] leading-none opacity-[.09] transition duration-500 group-hover:-rotate-12 group-hover:scale-110 group-hover:opacity-20">{sportMeta(t.sport).emoji}</span>

      <div className="relative flex items-start justify-between gap-3">
        <Avatar name={t.name} src={t.logoUrl} size="md" className="!rounded-2xl ring-2 ring-white/10" />
        <StatusBadge status={t.status} />
      </div>

      <div className="relative mt-5 flex-1">
        <p className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold uppercase tracking-widest text-orange-300">
          <span aria-hidden>{sportMeta(t.sport).emoji}</span>{sportName(t)}<span className="text-white/30">·</span><span className="text-white/60">{t.format === 'double' ? 'Double elim.' : 'Knockout'}</span>
        </p>
        <h3 className="font-display line-clamp-2 text-[1.7rem] uppercase leading-[1.05] text-ink transition group-hover:text-orange-200">{t.name}</h3>
        {t.status === 'completed' && t.championName && <p className="mt-2 flex items-center gap-1.5 truncate text-sm font-semibold text-amber-300"><Trophy className="h-3.5 w-3.5" />{t.championName}</p>}
        {t.registrationOpen && <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-accent/15 px-2.5 py-1 text-sm font-bold text-orange-300"><span className="h-1.5 w-1.5 animate-pulse-live rounded-full bg-orange-400" />Registration open</p>}
      </div>

      <div className="relative mt-5">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="font-display text-4xl leading-none text-ink">{pad(t.participantCount)}<span className="text-white/30">/{pad(t.maxParticipants)}</span></p>
            <p className="mt-1 text-sm font-semibold uppercase tracking-widest text-muted">{unit} {full ? '· full' : 'joined'}</p>
          </div>
          <div className="flex items-center gap-3">
            {t.startDate && <span className="flex items-center gap-1.5 whitespace-nowrap text-sm font-medium text-muted"><CalendarDays className="h-3.5 w-3.5" />{fmtDate(t.startDate)}</span>}
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white transition duration-300 group-hover:rotate-45 group-hover:bg-accent"><ArrowUpRight className="h-5 w-5" /></span>
          </div>
        </div>
        <div className="mt-3 flex gap-1" role="progressbar" aria-valuenow={filled} aria-valuemin={0} aria-valuemax={segs} aria-label="Capacity">
          {Array.from({ length: segs }, (_, i) => <span key={i} className={cx('h-1.5 flex-1 rounded-full transition-colors duration-500', i < filled ? (full ? 'bg-neon' : 'bg-accent') : 'bg-white/10')} style={{ transitionDelay: `${i * 40}ms` }} />)}
        </div>
      </div>
    </Link>
  );
}
