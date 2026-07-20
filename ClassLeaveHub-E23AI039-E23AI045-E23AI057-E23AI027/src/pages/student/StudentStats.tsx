import { useMemo, useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useRequests } from '@/hooks/useRequests';
import { useAuth } from '@/contexts/AuthContext';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { format, isSameMonth, eachDayOfInterval, startOfMonth, endOfMonth, getDay, subMonths, addMonths } from 'date-fns';
import {
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  Clock,
  XCircle,
  FileText,
  Briefcase,
  TrendingUp,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { PageSkeleton } from '@/components/PageSkeleton';
import { collection, onSnapshot, query, orderBy, doc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { Holiday, LeavePolicy } from '@/types';

const DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

const StudentStats = () => {
  const { userData } = useAuth();
  const { requests, loading } = useRequests();
  const navigate = useNavigate();
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [policies, setPolicies] = useState<LeavePolicy[]>([]);
  const [semesterConfig, setSemesterConfig] = useState<{ start: string; threshold: number }>({ 
    start: format(startOfMonth(new Date()), 'yyyy-MM-dd'), 
    threshold: 75 
  });
  const [settingsLoading, setSettingsLoading] = useState(true);

  useEffect(() => {
    const unsubH = onSnapshot(
      query(collection(db, 'holidays'), orderBy('date', 'asc')),
      snap => setHolidays(snap.docs.map(d => ({ id: d.id, ...d.data() }) as Holiday))
    );
    const unsubP = onSnapshot(collection(db, 'leavePolicies'), snap => {
      setPolicies(snap.docs.map(d => ({ id: d.id, ...d.data() }) as LeavePolicy));
    });
    const unsubS = onSnapshot(doc(db, 'systemSettings', 'global'), snap => {
      if (snap.exists()) {
        const data = snap.data();
        setSemesterConfig({
          start: data.semesterStart || format(startOfMonth(new Date()), 'yyyy-MM-dd'),
          threshold: data.minAttendancePercent ?? 75
        });
      }
      setSettingsLoading(false);
    });
    return () => { unsubH(); unsubP(); unsubS(); };
  }, []);

  const today = new Date();
  const [currentMonth, setCurrentMonth] = useState(today);

  const prevMonth = () => setCurrentMonth(subMonths(currentMonth, 1));
  const nextMonth = () => setCurrentMonth(addMonths(currentMonth, 1));

  const approved = requests.filter(r => r.status === 'approved');
  const pending = requests.filter(r => r.status === 'pending');
  const rejected = requests.filter(r => r.status === 'rejected');
  const leaves = requests.filter(r => r.type === 'leave' && r.status === 'approved');
  const ods = requests.filter(r => r.type === 'od' && r.status === 'approved');

  // Build set of dates covered by approved requests
  const markedDays = useMemo(() => {
    const map: Record<string, { type: 'leave' | 'od' | 'holiday'; status: 'approved' | 'pending' | 'rejected'; name?: string }> = {};
    // Holidays first (lower priority)
    holidays.forEach(h => { map[h.date] = { type: 'holiday', status: 'approved', name: h.name }; });
    // Then student requests (override holidays)
    requests.forEach(req => {
      if (req.status === 'rejected') return;
      try {
        const days = eachDayOfInterval({ start: req.fromDate, end: req.toDate });
        days.forEach(day => {
          const key = format(day, 'yyyy-MM-dd');
          map[key] = { type: req.type as 'leave' | 'od', status: req.status };
        });
      } catch (_) { }
    });
    return map;
  }, [requests, holidays]);

  // Calendar for current month
  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(currentMonth);
  const daysInMonth = eachDayOfInterval({ start: monthStart, end: monthEnd });
  const startPad = getDay(monthStart); // 0 = Sunday

  // Attendance stats (approved leaves/ods count as absences for leaves, not for OD)
  const approvedLeaveDays = useMemo(() => {
    return approved
      .filter(r => r.type === 'leave')
      .reduce((acc, r) => {
        try {
          return acc + eachDayOfInterval({ start: r.fromDate, end: r.toDate }).length;
        } catch (_) { return acc; }
      }, 0);
  }, [approved]);

  const approvedODDays = useMemo(() => {
    return approved
      .filter(r => r.type === 'od')
      .reduce((acc, r) => {
        try {
          return acc + eachDayOfInterval({ start: r.fromDate, end: r.toDate }).length;
        } catch (_) { return acc; }
      }, 0);
  }, [approved]);

  // Real Attendance: Calculates percentage from Semester Start until Today (excluding holidays/weekends)
  const semesterStats = useMemo(() => {
    try {
      const semStart = new Date(semesterConfig.start);
      // Ensure we don't calculate future days if today > semesterStart
      const lastCalculationDay = today;
      if (lastCalculationDay < semStart) return { total: 0, absent: 0, pct: 100 };

      const allDays = eachDayOfInterval({ start: semStart, end: lastCalculationDay });
      
      const workingDays = allDays.filter(d => {
        const dow = getDay(d);
        const dateKey = format(d, 'yyyy-MM-dd');
        const isWeekend = dow === 0 || dow === 6;
        const isHoliday = holidays.some(h => h.date === dateKey);
        return !isWeekend && !isHoliday;
      });

      const absentDays = approved
        .filter(r => r.type === 'leave')
        .reduce((acc, r) => {
          try {
            return acc + eachDayOfInterval({ start: r.fromDate, end: r.toDate })
              .filter(d => d >= semStart && d <= today && getDay(d) !== 0 && getDay(d) !== 6 && !holidays.some(h => h.date === format(d, 'yyyy-MM-dd'))).length;
          } catch (_) { return acc; }
        }, 0);

      const pct = workingDays.length > 0
        ? Math.max(0, Math.round(((workingDays.length - absentDays) / workingDays.length) * 100))
        : 100;

      return { total: workingDays.length, absent: absentDays, pct };
    } catch (_) {
      return { total: 0, absent: 0, pct: 100 };
    }
  }, [semesterConfig, approved, holidays, today]);

  const attendancePct = semesterStats.pct;

  if (loading || settingsLoading) return <PageSkeleton />;

  return (
    <div className="max-w-lg mx-auto pb-8 space-y-6">
      <button
        onClick={() => navigate(-1)}
        className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors"
      >
        <ArrowLeft className="h-4 w-4" />
        Back
      </button>

      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="inline-flex items-center justify-center w-10 h-10 rounded-xl gradient-primary">
          <CalendarDays className="h-5 w-5 text-primary-foreground" />
        </div>
        <div>
          <h1 className="text-xl font-bold">My Statistics</h1>
          <p className="text-sm text-muted-foreground">{userData?.name} · {userData?.department}</p>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-3">
        <Card className="border-0 shadow-sm">
          <CardContent className="p-4 flex flex-col items-center text-center">
            <div className="w-10 h-10 rounded-full bg-success/10 flex items-center justify-center mb-2">
              <CheckCircle2 className="h-5 w-5 text-success" />
            </div>
            <p className="text-2xl font-bold">{approved.length}</p>
            <p className="text-xs text-muted-foreground">Approved</p>
          </CardContent>
        </Card>
        <Card className="border-0 shadow-sm">
          <CardContent className="p-4 flex flex-col items-center text-center">
            <div className="w-10 h-10 rounded-full bg-warning/10 flex items-center justify-center mb-2">
              <Clock className="h-5 w-5 text-warning" />
            </div>
            <p className="text-2xl font-bold">{pending.length}</p>
            <p className="text-xs text-muted-foreground">Pending</p>
          </CardContent>
        </Card>
        <Card className="border-0 shadow-sm">
          <CardContent className="p-4 flex flex-col items-center text-center">
            <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center mb-2">
              <FileText className="h-5 w-5 text-primary" />
            </div>
            <p className="text-2xl font-bold">{leaves.length}</p>
            <p className="text-xs text-muted-foreground">Approved Leaves</p>
          </CardContent>
        </Card>
        <Card className="border-0 shadow-sm">
          <CardContent className="p-4 flex flex-col items-center text-center">
            <div className="w-10 h-10 rounded-full bg-accent/10 flex items-center justify-center mb-2">
              <Briefcase className="h-5 w-5 text-accent" />
            </div>
            <p className="text-2xl font-bold">{ods.length}</p>
            <p className="text-xs text-muted-foreground">Approved ODs</p>
          </CardContent>
        </Card>
      </div>

      {/* Attendance Card */}
      <Card className="border-0 shadow-sm">
        <CardHeader className="pb-2">
          <CardTitle className="text-base flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-primary" />
            Semester Attendance
          </CardTitle>
          <p className="text-[10px] text-muted-foreground -mt-1 ml-6 italic">
            Calculated from {format(new Date(semesterConfig.start), 'MMM d, yyyy')}
          </p>
        </CardHeader>
        <CardContent className="pt-0">
          <div className="flex items-center gap-4">
            <div className="relative w-20 h-20 shrink-0">
              <svg className="w-20 h-20 -rotate-90" viewBox="0 0 80 80">
                <circle cx="40" cy="40" r="30" fill="none" stroke="hsl(var(--muted))" strokeWidth="8" />
                <circle
                  cx="40" cy="40" r="30" fill="none"
                  stroke={attendancePct >= 75 ? 'hsl(var(--success))' : attendancePct >= 60 ? 'hsl(var(--warning))' : 'hsl(var(--destructive))'}
                  strokeWidth="8"
                  strokeDasharray={`${2 * Math.PI * 30}`}
                  strokeDashoffset={`${2 * Math.PI * 30 * (1 - attendancePct / 100)}`}
                  strokeLinecap="round"
                />
              </svg>
              <span className="absolute inset-0 flex items-center justify-center text-sm font-bold">
                {attendancePct}%
              </span>
            </div>
            <div className="space-y-1 text-sm">
              <p><span className="text-muted-foreground">Semester Working Days:</span> <span className="font-medium">{semesterStats.total}</span></p>
              <p><span className="text-muted-foreground">Leaves Taken:</span> <span className="font-medium text-destructive">{semesterStats.absent}</span></p>
              <p><span className="text-muted-foreground">OD Credit:</span> <span className="font-medium text-accent">{approvedODDays}</span></p>
              <p className={cn('text-xs font-semibold mt-1', attendancePct >= semesterConfig.threshold ? 'text-success' : 'text-destructive')}>
                {attendancePct >= semesterConfig.threshold ? `✓ Above minimum (${semesterConfig.threshold}%)` : `⚠ Below ${semesterConfig.threshold}% requirement`}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Leave Balance Section */}
      <div className="space-y-3">
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider ml-1">Leave Balance (Annual)</p>
        <div className="grid grid-cols-3 gap-2">
          {policies.map(policy => {
            const used = approved
              .filter(r => r.type === policy.type)
              .reduce((acc, r) => {
                try { return acc + eachDayOfInterval({ start: r.fromDate, end: r.toDate }).length; }
                catch { return acc; }
              }, 0);
            const remaining = Math.max(0, policy.maxDaysPerYear - used);
            return (
              <Card key={policy.id} className="border-0 shadow-sm">
                <CardContent className="p-3 text-center">
                  <p className="text-sm font-bold">{remaining} / {policy.maxDaysPerYear}</p>
                  <p className="text-[10px] text-muted-foreground">{policy.label}</p>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>

      {/* Calendar */}
      <Card className="border-0 shadow-sm">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base flex items-center gap-2">
              <CalendarDays className="h-4 w-4 text-primary" />
              {format(currentMonth, 'MMMM yyyy')}
            </CardTitle>
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={prevMonth}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={nextMonth}>
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-0">
          <div className="flex flex-wrap gap-3 text-xs mb-3">
            <div className="flex items-center gap-1">
              <div className="w-3 h-3 rounded-sm bg-primary/20 border border-primary/40" />
              <span className="text-muted-foreground">Leave</span>
            </div>
            <div className="flex items-center gap-1">
              <div className="w-3 h-3 rounded-sm bg-accent/20 border border-accent/40" />
              <span className="text-muted-foreground">On Duty</span>
            </div>
            <div className="flex items-center gap-1">
              <div className="w-3 h-3 rounded-sm bg-warning/20 border border-warning/40" />
              <span className="text-muted-foreground">Pending</span>
            </div>
            <div className="flex items-center gap-1">
              <div className="w-3 h-3 rounded-sm bg-rose-500/20 border border-rose-400/40" />
              <span className="text-muted-foreground">Holiday</span>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1">
            {/* Day headers */}
            {DAYS.map(d => (
              <div key={d} className="text-[10px] text-muted-foreground text-center py-1 font-medium">{d}</div>
            ))}

            {/* Empty padding cells */}
            {Array.from({ length: startPad }).map((_, i) => (
              <div key={`pad-${i}`} />
            ))}

            {daysInMonth.map(day => {
              const key = format(day, 'yyyy-MM-dd');
              const mark = markedDays[key];
              const isToday = format(day, 'yyyy-MM-dd') === format(today, 'yyyy-MM-dd');
              const isHoliday = mark?.type === 'holiday';

              return (
                <div
                  key={key}
                  title={isHoliday ? mark.name : undefined}
                  className={cn(
                    'aspect-square rounded-md flex items-center justify-center text-[11px] font-medium transition-colors cursor-default',
                    isToday && !mark && 'ring-2 ring-primary ring-offset-1 bg-primary text-primary-foreground',
                    isHoliday && 'bg-rose-500/15 text-rose-600 border border-rose-400/30',
                    mark?.status === 'approved' && mark.type === 'leave' && 'bg-primary/20 text-primary border border-primary/30',
                    mark?.status === 'approved' && mark.type === 'od' && 'bg-accent/20 text-accent border border-accent/30',
                    mark?.status === 'pending' && 'bg-warning/20 text-warning border border-warning/30',
                    !mark && !isToday && 'text-foreground hover:bg-muted',
                  )}
                >
                  {format(day, 'd')}
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Recent Requests */}
      <Card className="border-0 shadow-sm">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base">Recent Requests</CardTitle>
            <Button variant="ghost" size="sm" className="text-xs gap-1" onClick={() => navigate('/my-requests')}>
              View All <ArrowRight className="h-3 w-3" />
            </Button>
          </div>
        </CardHeader>
        <CardContent className="pt-0 space-y-2">
          {requests.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">No requests yet</p>
          ) : (
            requests.slice(0, 5).map(req => (
              <div key={req.id} className="flex items-center justify-between py-2 border-b border-border last:border-0">
                <div className="flex items-center gap-2">
                  <span className={cn(
                    'text-[10px] px-2 py-0.5 rounded-full font-semibold',
                    req.type === 'od' ? 'bg-accent/10 text-accent' : 'bg-primary/10 text-primary'
                  )}>
                    {req.type === 'od' ? 'OD' : 'Leave'}
                  </span>
                  <div>
                    <p className="text-xs font-medium">{format(req.fromDate, 'MMM d')} – {format(req.toDate, 'MMM d')}</p>
                    <p className="text-[10px] text-muted-foreground line-clamp-1">{req.reason}</p>
                  </div>
                </div>
                <Badge className={cn(
                  'text-[10px] capitalize px-2',
                  req.status === 'approved' && 'bg-success/10 text-success border-success/20',
                  req.status === 'pending' && 'bg-warning/10 text-warning border-warning/20',
                  req.status === 'rejected' && 'bg-destructive/10 text-destructive border-destructive/20',
                )}>
                  {req.status === 'approved' ? <CheckCircle2 className="h-3 w-3 inline mr-0.5" /> :
                    req.status === 'pending' ? <Clock className="h-3 w-3 inline mr-0.5" /> :
                      <XCircle className="h-3 w-3 inline mr-0.5" />}
                  {req.status}
                </Badge>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Button className="w-full" onClick={() => navigate('/new-request')}>
        <FileText className="h-4 w-4 mr-2" />
        New Leave / OD Request
      </Button>
    </div>
  );
};

export default StudentStats;
