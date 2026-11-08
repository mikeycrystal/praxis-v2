import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle } from 'react-native-svg';

import { supabase } from '../../services/supabase';

// Notifications tab on the analytics screen (Ayuka 2026-11-07, same as the website's): what went out
// each day, who it went to and who tapped it, plus who has notifications on. "Sent" is what we handed
// to Apple; Apple never tells us when a notification shows on a lock screen. "Opened" is a tap on it.

type SendRow = { sent_at: string; user_id: string; push_type: string; slot: string | null; title: string | null; article_id: string | null };
type OpenRow = { created_at: string; user_id: string | null; push_type: string | null; article_id: string | null };
type PersonRow = { user_id: string; name: string; notifications_on: boolean };
type Payload = { sends: SendRow[]; opens: OpenRow[]; people: PersonRow[]; total_accounts: number };

type Recipient = { userId: string; name: string; openedAt: string | null };
type Push = { key: string; day: string; label: string; color: string; title: string; times: string[]; recipients: Recipient[]; sent: number; opened: number };

const COLORS = {
  card: '#FFFDF9', text: '#302C27', muted: '#7E766C', border: '#E3DACB', green: '#5F7D4D', greenDark: '#4A6439',
  greenSoft: '#E7F0DF', track: '#EFEAE0', faint: '#C9C1B4',
};
const TZ = 'America/New_York';
// A tap counts for a push when it comes from someone it went to, within this long after it went out.
const OPEN_WINDOW_MS = 14 * 3600 * 1000;

const KINDS: Record<string, { label: string; color: string }> = {
  manual: { label: 'Breaking', color: '#C4473B' },
  digest: { label: '8am digest', color: '#2F6B45' },
  news: { label: '6pm story', color: '#C98A3F' },
  split: { label: 'Other side', color: '#5B72A8' },
  streak: { label: 'Streak', color: '#8F6BB3' },
  winback: { label: 'Win-back', color: '#8B948C' },
};
const FALLBACK_TITLES: Record<string, string> = { streak: 'Keep your streak alive', winback: 'We miss you (win-back)' };
const AVATAR_COLORS = ['#5F7D4D', '#C98A3F', '#5B72A8', '#8F6BB3', '#3D8B8B', '#B0605A'];

// Intl only: never new Date(localeString) on Hermes.
const dayKey = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
const timeLabel = (iso: string) => new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
const dayLabel = (key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' }).format(Date.UTC(y, m - 1, d));
};
const shiftDay = (key: string, days: number) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};
const pct = (part: number, whole: number) => (whole ? `${Math.round((100 * part) / whole)}%` : '–');
const initials = (name: string) => name.split(/\s+/).map((w) => w[0] ?? '').slice(0, 2).join('').toUpperCase();
const kindOf = (send: SendRow) => KINDS[send.slot === 'manual' ? 'manual' : send.push_type] ?? { label: send.push_type, color: '#8B948C' };

const buildPushes = (payload: Payload): Push[] => {
  const names = new Map(payload.people.map((p) => [p.user_id, p.name]));
  // One push = same day, kind and headline; the 8am digest goes out per time zone, so it has several send times.
  const groups = new Map<string, { day: string; label: string; color: string; title: string; type: string; first: number; times: string[]; users: string[]; articles: Set<string> }>();
  for (const send of payload.sends) {
    const kind = kindOf(send);
    const title = (send.title ?? FALLBACK_TITLES[send.push_type] ?? '').split('\n')[0].replace(/\.$/, '');
    const day = dayKey(send.sent_at);
    const key = `${day}|${kind.label}|${title}`;
    const group = groups.get(key) ?? { day, label: kind.label, color: kind.color, title, type: send.push_type, first: Date.parse(send.sent_at), times: [], users: [], articles: new Set<string>() };
    // Manual sends can be logged a minute apart; show the first time only.
    const time = timeLabel(send.sent_at);
    if ((send.slot !== 'manual' || group.times.length === 0) && !group.times.includes(time)) group.times.push(time);
    if (!group.users.includes(send.user_id)) group.users.push(send.user_id);
    if (send.article_id) group.articles.add(String(send.article_id));
    groups.set(key, group);
  }

  const usedOpens = new Set<number>();
  return [...groups.entries()].map(([key, group]) => {
    const openedAt = new Map<string, string>();
    payload.opens.forEach((open, index) => {
      if (usedOpens.has(index) || !open.user_id || !group.users.includes(open.user_id) || openedAt.has(open.user_id)) return;
      const at = Date.parse(open.created_at);
      if (at < group.first - 2 * 60 * 1000 || at > group.first + OPEN_WINDOW_MS) return;
      const matches = open.article_id ? group.articles.has(String(open.article_id)) : open.push_type === group.type;
      if (!matches) return;
      openedAt.set(open.user_id, timeLabel(open.created_at));
      usedOpens.add(index);
    });
    const recipients = group.users
      .map((userId) => ({ userId, name: names.get(userId) ?? 'Unnamed', openedAt: openedAt.get(userId) ?? null }))
      .sort((a, b) => Number(Boolean(b.openedAt)) - Number(Boolean(a.openedAt)));
    return { key, day: group.day, label: group.label, color: group.color, title: group.title, times: group.times, recipients, sent: recipients.length, opened: openedAt.size };
  });
};

function Avatar({ name, color, size = 30, dim = false }: { name: string; color: string; size?: number; dim?: boolean }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: dim ? '#ECE6DA' : color }}>
      <Text style={{ fontSize: size * 0.38, fontWeight: '800', color: dim ? '#A39B8F' : '#FFFDF9' }}>{initials(name)}</Text>
    </View>
  );
}

function Kpi({ title, value, detail }: { title: string; value: string; detail: string }) {
  return (
    <View style={s.kpi}>
      <Text style={s.kpiTitle}>{title}</Text>
      <Text style={s.kpiValue}>{value}</Text>
      <Text style={s.kpiDetail}>{detail}</Text>
    </View>
  );
}

export function NotificationsTab({ days, refreshKey }: { days: number | null; refreshKey: number }) {
  const [payload, setPayload] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openDays, setOpenDays] = useState<Set<string>>(new Set());
  const [openPush, setOpenPush] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const call = () => supabase.rpc('analytics_notifications', { p_days: days });
    let { data, error: rpcError } = await call();
    // A cold database can push the first call past the 8s limit; the second runs warm.
    if (rpcError?.message.includes('statement timeout')) ({ data, error: rpcError } = await call());
    if (rpcError) setError(rpcError.message);
    else setPayload(data as Payload);
  }, [days]);

  useEffect(() => { void load(); }, [load, refreshKey]);

  const today = dayKey(new Date().toISOString());
  const cutoff = days == null ? null : shiftDay(today, -(days - 1));
  const pushes = useMemo(() => (payload ? buildPushes(payload).filter((p) => !cutoff || p.day >= cutoff) : []), [payload, cutoff]);
  const dayKeys = useMemo(() => [...new Set(pushes.map((p) => p.day))].sort().reverse(), [pushes]);

  // The newest day starts open so the latest pushes are one tap away.
  useEffect(() => {
    if (dayKeys.length) setOpenDays((current) => (current.size ? current : new Set([dayKeys[0]])));
  }, [dayKeys]);

  const people = useMemo(() => {
    if (!payload) return [];
    const stats = new Map<string, { sent: number; opened: number }>();
    for (const push of pushes) {
      for (const r of push.recipients) {
        const entry = stats.get(r.userId) ?? { sent: 0, opened: 0 };
        entry.sent += 1;
        if (r.openedAt) entry.opened += 1;
        stats.set(r.userId, entry);
      }
    }
    return payload.people
      .filter((p) => p.notifications_on)
      .map((p) => ({ ...p, ...(stats.get(p.user_id) ?? { sent: 0, opened: 0 }) }))
      .sort((a, b) => (b.sent ? b.opened / b.sent : -1) - (a.sent ? a.opened / a.sent : -1) || b.sent - a.sent);
  }, [payload, pushes]);
  const avatarColor = useMemo(() => new Map(people.map((p, i) => [p.user_id, AVATAR_COLORS[i % AVATAR_COLORS.length]])), [people]);

  if (error) return <View style={s.error}><Text style={s.errorText}>Notifications failed to load: {error}</Text></View>;
  if (!payload) return <ActivityIndicator size="large" color={COLORS.green} style={{ marginVertical: 56 }} />;

  const sent = pushes.reduce((a, p) => a + p.sent, 0);
  const opened = pushes.reduce((a, p) => a + p.opened, 0);
  const share = payload.total_accounts ? people.length / payload.total_accounts : 0;
  const ring = 2 * Math.PI * 24;

  const chartDays = Array.from({ length: Math.min(days ?? 14, 14) }, (_, i) => shiftDay(today, -i)).reverse();
  const chart = chartDays.map((day) => {
    const ps = pushes.filter((p) => p.day === day);
    return { day, sent: ps.reduce((a, p) => a + p.sent, 0), opened: ps.reduce((a, p) => a + p.opened, 0) };
  });
  const chartMax = Math.max(1, ...chart.map((c) => c.sent));
  const BAR_H = 96;

  const toggleDay = (day: string) => setOpenDays((current) => {
    const next = new Set(current);
    if (next.has(day)) next.delete(day); else next.add(day);
    return next;
  });

  return (
    <View style={{ gap: 12 }}>
      <LinearGradient colors={[COLORS.green, COLORS.greenDark]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.hero}>
        <Svg width={60} height={60} viewBox="0 0 60 60">
          <Circle cx={30} cy={30} r={24} fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth={7} />
          <Circle cx={30} cy={30} r={24} fill="none" stroke="#FFFDF9" strokeWidth={7} strokeLinecap="round" strokeDasharray={`${ring * share} ${ring}`} transform="rotate(-90 30 30)" />
        </Svg>
        <View style={{ flex: 1 }}>
          <Text style={s.heroLabel}>Notifications on</Text>
          <Text style={s.heroValue}>{people.length} people</Text>
          <Text style={s.heroLabel}>of {payload.total_accounts} accounts · {pct(people.length, payload.total_accounts)}</Text>
        </View>
      </LinearGradient>
      <View style={s.kpiRow}>
        <Kpi title="Sent" value={String(sent)} detail={`${pushes.length} pushes`} />
        <Kpi title="Opened" value={String(opened)} detail="tapped it" />
        <Kpi title="Open rate" value={pct(opened, sent)} detail="opened ÷ sent" />
      </View>

      <View style={s.panel}>
        <View style={s.panelHead}><Text style={s.panelTitle}>Who has notifications on</Text><Text style={s.panelNote}>opened</Text></View>
        {people.map((p) => (
          <View key={p.user_id} style={s.personRow}>
            <Avatar name={p.name} color={avatarColor.get(p.user_id) ?? AVATAR_COLORS[0]} />
            <Text style={s.personName} numberOfLines={1}>{p.name}</Text>
            <View style={s.track}><View style={[s.fill, { width: `${p.sent ? (100 * p.opened) / p.sent : 0}%` }]} /></View>
            <Text style={s.personStat}><Text style={{ color: COLORS.text, fontWeight: '800' }}>{p.opened}</Text> of {p.sent}</Text>
          </View>
        ))}
        {people.length === 0 ? <Text style={s.empty}>Nobody has notifications on yet.</Text> : null}
      </View>

      <View style={s.panel}>
        <View style={s.panelHead}>
          <Text style={s.panelTitle}>Each day</Text>
          <View style={s.legend}>
            <View style={[s.swatch, { backgroundColor: COLORS.green }]} /><Text style={s.panelNote}>opened</Text>
            <View style={[s.swatch, { backgroundColor: COLORS.greenSoft, marginLeft: 8 }]} /><Text style={s.panelNote}>sent</Text>
          </View>
        </View>
        <View style={s.bars}>
          {chart.map((c) => (
            <View key={c.day} style={s.barCol}>
              {/* 14 columns are too narrow for "opened/sent"; the green fill shows the opens there. */}
              <Text style={s.barValue} numberOfLines={1}>
                {c.opened && chart.length <= 7 ? <Text style={{ color: COLORS.green, fontWeight: '800' }}>{c.opened}/</Text> : null}{c.sent || ''}
              </Text>
              <View style={{ height: BAR_H, alignSelf: 'stretch', justifyContent: 'flex-end', alignItems: 'center' }}>
                <View style={[s.bar, { height: (BAR_H * c.sent) / chartMax }]}>
                  <View style={{ height: (BAR_H * c.opened) / chartMax, backgroundColor: COLORS.green }} />
                </View>
              </View>
            </View>
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: 4 }}>
          {chart.map((c) => {
            const [weekday, ...rest] = dayLabel(c.day).replace(',', '').split(' ');
            return (
              <View key={c.day} style={{ flex: 1, alignItems: 'center' }}>
                <Text style={s.barDay}>{chart.length > 7 ? weekday[0] : weekday}</Text>
                <Text style={s.barDate}>{chart.length > 7 ? rest[1] : rest.join(' ')}</Text>
              </View>
            );
          })}
        </View>
      </View>

      <View style={s.panel}>
        <View style={s.panelHead}><Text style={s.panelTitle}>Every notification</Text><Text style={s.panelNote}>tap a day, then a push</Text></View>
        {dayKeys.length === 0 ? <Text style={s.empty}>No notifications in this window.</Text> : null}
        {dayKeys.map((day) => {
          const ps = pushes.filter((p) => p.day === day).reverse();
          const daySent = ps.reduce((a, p) => a + p.sent, 0);
          const dayOpened = ps.reduce((a, p) => a + p.opened, 0);
          const isOpen = openDays.has(day);
          return (
            <View key={day} style={[s.day, isOpen && s.dayOpen]}>
              <TouchableOpacity onPress={() => toggleDay(day)} style={[s.dayHead, isOpen && s.dayHeadOpen]}>
                <Ionicons name={isOpen ? 'chevron-up' : 'chevron-down'} size={15} color={COLORS.muted} />
                <Text style={s.dayName}>{dayLabel(day)}</Text>
                <Text style={s.dayStat}><Text style={s.dayNum}>{daySent}</Text> sent</Text>
                <Text style={s.dayStat}><Text style={[s.dayNum, { color: dayOpened ? COLORS.green : COLORS.faint }]}>{dayOpened}</Text> opened</Text>
                <View style={[s.pillRate, !dayOpened && s.pillRateZero]}><Text style={[s.pillRateText, !dayOpened && { color: '#A39B8F' }]}>{pct(dayOpened, daySent)}</Text></View>
              </TouchableOpacity>
              {isOpen ? (
                <View style={{ padding: 7, gap: 6 }}>
                  {ps.map((p) => {
                    const expanded = openPush === p.key;
                    return (
                      <View key={p.key} style={[s.push, expanded && s.pushOpen]}>
                        <View style={[s.pushStripe, { backgroundColor: p.color }]} />
                        <TouchableOpacity onPress={() => setOpenPush(expanded ? null : p.key)} style={s.pushHead}>
                          <View style={{ flex: 1 }}>
                            <Text style={s.pushMeta}><Text style={[s.pushKind, { color: p.color }]}>{p.label.toUpperCase()}</Text>   {p.times.join(' · ')}</Text>
                            <Text style={s.pushTitle}>{p.title}</Text>
                          </View>
                          <View style={s.pushCount}><Text style={s.pushNum}>{p.sent}</Text><Text style={s.pushUnit}>sent</Text></View>
                          <View style={s.pushCount}><Text style={[s.pushNum, { color: p.opened ? COLORS.green : COLORS.faint }]}>{p.opened}</Text><Text style={s.pushUnit}>opened</Text></View>
                          <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={15} color={COLORS.muted} />
                        </TouchableOpacity>
                        {expanded ? (
                          <View style={s.recipients}>
                            <Text style={s.recipientsTitle}>{p.opened} of {p.sent} opened</Text>
                            <View style={s.chips}>
                              {p.recipients.map((r) => (
                                <View key={r.userId} style={[s.chip, r.openedAt ? s.chipOpened : null]}>
                                  <Avatar name={r.name} color={avatarColor.get(r.userId) ?? AVATAR_COLORS[0]} size={22} dim={!r.openedAt} />
                                  <Text style={[s.chipName, r.openedAt ? { color: COLORS.text, fontWeight: '700' } : null]}>{r.name.split(' ')[0]}</Text>
                                  {r.openedAt ? <Text style={s.chipTime}>✓ {r.openedAt}</Text> : null}
                                </View>
                              ))}
                            </View>
                          </View>
                        ) : null}
                      </View>
                    );
                  })}
                </View>
              ) : null}
            </View>
          );
        })}
      </View>

      <Text style={s.footnote}>
        Sent = people we sent it to (Apple doesn’t report when it shows on a lock screen). Opened = tapped the notification within 14 hours.
        Times are Eastern; the 8am digest goes out at 8am in each person’s own time zone, so it can show two times. Guest phones get pushes
        too but aren’t listed here.
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: 20, padding: 16 },
  heroLabel: { color: '#DCE7D3', fontSize: 12, fontWeight: '600' },
  heroValue: { color: '#FFFDF9', fontSize: 28, fontWeight: '800', letterSpacing: -0.6, marginVertical: 1 },
  kpiRow: { flexDirection: 'row', gap: 9 },
  kpi: { flex: 1, backgroundColor: COLORS.card, borderColor: '#EDE5D8', borderWidth: 1, borderRadius: 18, padding: 12 },
  kpiTitle: { color: COLORS.muted, fontSize: 10, fontWeight: '800', letterSpacing: 0.6, textTransform: 'uppercase' },
  kpiValue: { color: COLORS.text, fontSize: 25, fontWeight: '800', letterSpacing: -0.8, marginTop: 6 },
  kpiDetail: { color: COLORS.muted, fontSize: 11 },
  panel: { backgroundColor: COLORS.card, borderColor: '#E7DED1', borderWidth: 1, borderRadius: 20, padding: 14, gap: 4 },
  panelHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6, gap: 8 },
  panelTitle: { color: COLORS.text, fontSize: 16, fontWeight: '800' },
  panelNote: { color: COLORS.muted, fontSize: 11 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  swatch: { width: 8, height: 8, borderRadius: 2 },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  personName: { width: 112, color: COLORS.text, fontSize: 13.5, fontWeight: '700' },
  track: { flex: 1, height: 7, borderRadius: 4, backgroundColor: COLORS.track, overflow: 'hidden' },
  fill: { height: 7, borderRadius: 4, backgroundColor: COLORS.green },
  personStat: { width: 50, textAlign: 'right', color: COLORS.muted, fontSize: 12.5 },
  empty: { color: COLORS.muted, fontSize: 13, textAlign: 'center', paddingVertical: 14 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 4, borderBottomWidth: 1, borderBottomColor: '#EEE7DB' },
  barCol: { flex: 1, alignItems: 'center' },
  barValue: { color: COLORS.muted, fontSize: 10, marginBottom: 4 },
  bar: { width: '100%', maxWidth: 30, backgroundColor: COLORS.greenSoft, borderTopLeftRadius: 7, borderTopRightRadius: 7, overflow: 'hidden', justifyContent: 'flex-end' },
  barDay: { color: COLORS.text, fontSize: 10.5, fontWeight: '700', marginTop: 5 },
  barDate: { color: COLORS.muted, fontSize: 10 },
  day: { borderWidth: 1, borderColor: '#EEE7DB', borderRadius: 14, overflow: 'hidden', marginTop: 6 },
  dayOpen: { borderColor: '#D5E3CA' },
  dayHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 11, paddingVertical: 11 },
  dayHeadOpen: { backgroundColor: '#F3F7EE', borderBottomWidth: 1, borderBottomColor: '#EEE7DB' },
  dayName: { flex: 1, color: COLORS.text, fontSize: 14, fontWeight: '800' },
  dayStat: { color: COLORS.muted, fontSize: 12 },
  dayNum: { color: COLORS.text, fontWeight: '800' },
  pillRate: { backgroundColor: COLORS.greenSoft, borderRadius: 10, paddingHorizontal: 7, paddingVertical: 2 },
  pillRateZero: { backgroundColor: '#F2EEE6' },
  pillRateText: { color: COLORS.green, fontSize: 11, fontWeight: '800' },
  push: { backgroundColor: '#FAF7F0', borderRadius: 13, overflow: 'hidden' },
  pushOpen: { backgroundColor: COLORS.card, borderWidth: 1.5, borderColor: '#D5E3CA' },
  pushStripe: { position: 'absolute', left: 0, top: 11, bottom: 11, width: 4, borderRadius: 2 },
  pushHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 11, paddingLeft: 14, paddingRight: 10 },
  pushMeta: { color: COLORS.muted, fontSize: 11, marginBottom: 3 },
  pushKind: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.4 },
  pushTitle: { color: COLORS.text, fontSize: 13.5, fontWeight: '600', lineHeight: 18 },
  pushCount: { width: 40, alignItems: 'center' },
  pushNum: { color: COLORS.text, fontSize: 15, fontWeight: '800' },
  pushUnit: { color: COLORS.muted, fontSize: 10 },
  recipients: { marginHorizontal: 14, borderTopWidth: 1, borderTopColor: '#EEE7DB', paddingVertical: 10 },
  recipientsTitle: { color: COLORS.muted, fontSize: 11.5, fontWeight: '700', marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 14, paddingVertical: 3, paddingLeft: 3, paddingRight: 10, backgroundColor: '#F2EEE6' },
  chipOpened: { backgroundColor: COLORS.greenSoft },
  chipName: { color: COLORS.muted, fontSize: 12.5 },
  chipTime: { color: COLORS.green, fontSize: 11.5, fontWeight: '800' },
  footnote: { color: COLORS.muted, fontSize: 12, lineHeight: 17, paddingHorizontal: 2 },
  error: { backgroundColor: '#FBE9E5', borderColor: '#E9B8AC', borderWidth: 1, borderRadius: 15, padding: 13 },
  errorText: { color: '#A94734', fontSize: 13, lineHeight: 18 },
});
