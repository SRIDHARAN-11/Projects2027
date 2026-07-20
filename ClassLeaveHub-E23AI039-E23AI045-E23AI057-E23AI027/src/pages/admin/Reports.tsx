import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { collection, query, onSnapshot, orderBy, doc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/contexts/AuthContext';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend,
} from 'recharts';
import { format, eachDayOfInterval, getDay, startOfYear, endOfYear, startOfMonth } from 'date-fns';
import {
  ArrowLeft,
  BarChart3,
  TrendingUp,
  Users,
  CheckCircle2,
  XCircle,
  Clock,
  Download,
  Search,
  FileText,
  Briefcase,
  AlertTriangle,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { PageSkeleton } from '@/components/PageSkeleton';
import type { LeaveRequest, User, Holiday } from '@/types';

const COLORS = {
  approved: 'hsl(var(--success))',
  rejected: 'hsl(var(--destructive))',
  pending: 'hsl(var(--warning))',
  leave: 'hsl(var(--primary))',
  od: 'hsl(var(--accent))',
};

const Reports = () => {
  const navigate = useNavigate();
  const { userData } = useAuth();
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterDept, setFilterDept] = useState('all');
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [semesterStart, setSemesterStart] = useState<string>(format(startOfMonth(new Date()), 'yyyy-MM-dd'));

  useEffect(() => {
    const q = query(collection(db, 'leaveRequests'), orderBy('createdAt', 'desc'));
    const unsub1 = onSnapshot(q, snap => {
      setRequests(snap.docs.map(d => {
        const data = d.data();
        return {
          id: d.id, ...data,
          fromDate: data.fromDate?.toDate() || new Date(),
          toDate: data.toDate?.toDate() || new Date(),
          createdAt: data.createdAt?.toDate() || new Date(),
          updatedAt: data.updatedAt?.toDate() || new Date(),
        } as LeaveRequest;
      }));
    });

    const unsub2 = onSnapshot(collection(db, 'users'), snap => {
      setUsers(snap.docs.map(d => ({
        uid: d.id, ...d.data(),
        createdAt: d.data().createdAt?.toDate?.() || new Date(),
      }) as User));
      setLoading(false);
    });

    return () => { unsub1(); unsub2(); };
  }, []);

  // Load holidays and system config
  useEffect(() => {
    const unsubH = onSnapshot(collection(db, 'holidays'), snap => {
      setHolidays(snap.docs.map(d => ({ id: d.id, ...d.data() }) as Holiday));
    });
    const unsubS = onSnapshot(doc(db, 'systemSettings', 'global'), snap => {
      if (snap.exists()) {
        const data = snap.data();
        if (data.semesterStart) setSemesterStart(data.semesterStart);
      }
    });
    return () => { unsubH(); unsubS(); };
  }, []);

  // Departments
  const depts = Array.from(new Set(users.map(u => u.department).filter(Boolean)));

  const filteredReqs = requests.filter(r => {
    if (filterDept !== 'all' && r.department !== filterDept) return false;
    if (search && !r.studentName?.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  // Status breakdown
  const statusData = [
    { name: 'Approved', value: filteredReqs.filter(r => r.status === 'approved').length, color: COLORS.approved },
    { name: 'Pending', value: filteredReqs.filter(r => r.status === 'pending').length, color: COLORS.pending },
    { name: 'Rejected', value: filteredReqs.filter(r => r.status === 'rejected').length, color: COLORS.rejected },
  ];

  // Type breakdown
  const typeData = [
    { name: 'Leave', value: filteredReqs.filter(r => r.type === 'leave').length, color: COLORS.leave },
    { name: 'On Duty', value: filteredReqs.filter(r => r.type === 'od').length, color: COLORS.od },
  ];

  // Per-department request counts
  const deptData = depts.map(dept => ({
    dept: dept.length > 8 ? dept.slice(0, 8) + '..' : dept,
    leave: requests.filter(r => r.department === dept && r.type === 'leave').length,
    od: requests.filter(r => r.department === dept && r.type === 'od').length,
  }));

  // Monthly trend
  const monthlyMap: Record<string, { leave: number; od: number }> = {};
  requests.forEach(r => {
    const month = format(r.createdAt, 'MMM yy');
    if (!monthlyMap[month]) monthlyMap[month] = { leave: 0, od: 0 };
    if (r.type === 'leave') monthlyMap[month].leave++;
    else monthlyMap[month].od++;
  });
  const monthlyData = Object.entries(monthlyMap).slice(-6).map(([month, v]) => ({ month, ...v }));

  // Students with low attendance (real semester-based calculation)
  const students = users.filter(u => u.role === 'student');
  const semStart = new Date(semesterStart);
  const nowDate = new Date();

  const studentAttendance = students.map(student => {
    const reqs = requests.filter(r => r.studentId === student.uid && r.status === 'approved' && r.type === 'leave');

    let workingDays = 0;
    let absentDays = 0;
    try {
      if (nowDate >= semStart) {
        const allDays = eachDayOfInterval({ start: semStart, end: nowDate });
        workingDays = allDays.filter(d => {
          const dow = getDay(d);
          const dateKey = format(d, 'yyyy-MM-dd');
          return dow !== 0 && dow !== 6 && !holidays.some(h => h.date === dateKey);
        }).length;

        absentDays = reqs.reduce((acc, r) => {
          try {
            return acc + eachDayOfInterval({ start: r.fromDate, end: r.toDate })
              .filter(d => d >= semStart && d <= nowDate && getDay(d) !== 0 && getDay(d) !== 6 && !holidays.some(h => h.date === format(d, 'yyyy-MM-dd'))).length;
          } catch { return acc; }
        }, 0);
      }
    } catch {}

    const pct = workingDays > 0 ? Math.max(0, Math.round(((workingDays - absentDays) / workingDays) * 100)) : 100;
    return { student, leaveDays: absentDays, pct };
  }).filter(s => {
    if (search && !s.student.name.toLowerCase().includes(search.toLowerCase())) return false;
    if (filterDept !== 'all' && s.student.department !== filterDept) return false;
    return true;
  }).sort((a, b) => a.pct - b.pct);

  const lowAttendance = studentAttendance.filter(s => s.pct < 75);

  const handleExportCSV = () => {
    const headers = 'Student,Department,Year,Type,From,To,Status,Submitted\n';
    const rows = filteredReqs.map(r =>
      `"${r.studentName || ''}","${r.department}","${r.year}","${r.type}","${format(r.fromDate, 'yyyy-MM-dd')}","${format(r.toDate, 'yyyy-MM-dd')}","${r.status}","${format(r.createdAt, 'yyyy-MM-dd')}"`
    ).join('\n');
    const blob = new Blob([headers + rows], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `leave-report-${format(new Date(), 'yyyy-MM-dd')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) return <PageSkeleton />;

  return (
    <div className="max-w-3xl mx-auto pb-8 space-y-6">
      <button onClick={() => navigate(-1)} className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors">
        <ArrowLeft className="h-4 w-4" />Back
      </button>

      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="inline-flex items-center justify-center w-10 h-10 rounded-xl gradient-primary">
            <BarChart3 className="h-5 w-5 text-primary-foreground" />
          </div>
          <div>
            <h1 className="text-xl font-bold">Reports & Analytics</h1>
            <p className="text-sm text-muted-foreground">{filteredReqs.length} total requests</p>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={handleExportCSV} className="gap-2">
          <Download className="h-4 w-4" />CSV
        </Button>
      </div>

      {/* Filters */}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Search student..." value={search} onChange={e => setSearch(e.target.value)} className="pl-10" />
        </div>
        <select
          value={filterDept}
          onChange={e => setFilterDept(e.target.value)}
          className="border border-input bg-background rounded-md px-3 text-sm"
        >
          <option value="all">All Depts</option>
          {depts.map(d => <option key={d} value={d}>{d}</option>)}
        </select>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Total Students', value: students.length, icon: Users, color: 'text-primary', bg: 'bg-primary/10' },
          { label: 'Requests This Year', value: filteredReqs.length, icon: FileText, color: 'text-accent', bg: 'bg-accent/10' },
          { label: 'Low Attendance', value: lowAttendance.length, icon: AlertTriangle, color: 'text-destructive', bg: 'bg-destructive/10' },
          { label: 'Pending Review', value: filteredReqs.filter(r => r.status === 'pending').length, icon: Clock, color: 'text-warning', bg: 'bg-warning/10' },
        ].map(kpi => (
          <Card key={kpi.label} className="border-0 shadow-sm">
            <CardContent className="p-4 flex flex-col items-center text-center">
              <div className={cn('w-9 h-9 rounded-full flex items-center justify-center mb-2', kpi.bg)}>
                <kpi.icon className={cn('h-4 w-4', kpi.color)} />
              </div>
              <p className="text-2xl font-bold">{kpi.value}</p>
              <p className="text-[10px] text-muted-foreground">{kpi.label}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Status Pie */}
        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-2"><CardTitle className="text-sm">By Status</CardTitle></CardHeader>
          <CardContent className="pt-0">
            <ResponsiveContainer width="100%" height={180}>
              <PieChart>
                <Pie data={statusData} cx="50%" cy="50%" innerRadius={45} outerRadius={70} dataKey="value" paddingAngle={3}>
                  {statusData.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                </Pie>
                <Tooltip formatter={(v: number) => [v, 'Count']} />
                <Legend iconSize={10} iconType="circle" formatter={(v) => <span className="text-xs">{v}</span>} />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Type Pie */}
        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-2"><CardTitle className="text-sm">Leave vs On Duty</CardTitle></CardHeader>
          <CardContent className="pt-0">
            <ResponsiveContainer width="100%" height={180}>
              <PieChart>
                <Pie data={typeData} cx="50%" cy="50%" innerRadius={45} outerRadius={70} dataKey="value" paddingAngle={3}>
                  {typeData.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                </Pie>
                <Tooltip formatter={(v: number) => [v, 'Count']} />
                <Legend iconSize={10} iconType="circle" formatter={(v) => <span className="text-xs">{v}</span>} />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Dept Chart */}
      {deptData.length > 0 && (
        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-2"><CardTitle className="text-sm">Requests by Department</CardTitle></CardHeader>
          <CardContent className="pt-0">
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={deptData} barSize={14}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="dept" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="leave" name="Leave" fill={COLORS.leave} radius={[3, 3, 0, 0]} />
                <Bar dataKey="od" name="On Duty" fill={COLORS.od} radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}

      {/* Monthly Trend */}
      {monthlyData.length > 0 && (
        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-2"><CardTitle className="text-sm">Monthly Trend (Last 6 Months)</CardTitle></CardHeader>
          <CardContent className="pt-0">
            <ResponsiveContainer width="100%" height={180}>
              <BarChart data={monthlyData} barSize={14}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="leave" name="Leave" fill={COLORS.leave} radius={[3, 3, 0, 0]} />
                <Bar dataKey="od" name="On Duty" fill={COLORS.od} radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}

      {/* Low Attendance Alert */}
      {lowAttendance.length > 0 && (
        <Card className="border-0 shadow-sm border-l-4 border-l-destructive">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-4 w-4" />
              Low Attendance Students ({lowAttendance.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0 space-y-2">
            {lowAttendance.map(({ student, pct, leaveDays }) => (
              <div key={student.uid} className="flex items-center justify-between py-2 border-b border-border last:border-0">
                <div>
                  <p className="text-sm font-medium">{student.name}</p>
                  <p className="text-xs text-muted-foreground">{student.department} · {leaveDays} leave days</p>
                </div>
                <span className="text-xs font-bold px-2 py-1 bg-destructive/10 text-destructive rounded-full">{pct}%</span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Request Table */}
      <Card className="border-0 shadow-sm">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm">All Requests</CardTitle>
            <span className="text-xs text-muted-foreground">{filteredReqs.length} records</span>
          </div>
        </CardHeader>
        <CardContent className="pt-0 space-y-2">
          {filteredReqs.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">No requests found</p>
          ) : (
            filteredReqs.slice(0, 50).map(req => (
              <div key={req.id} className="flex items-center justify-between py-2 border-b border-border last:border-0">
                <div className="flex items-center gap-2">
                  <span className={cn(
                    'text-[10px] px-1.5 py-0.5 rounded font-semibold',
                    req.type === 'od' ? 'bg-accent/15 text-accent' : 'bg-primary/15 text-primary'
                  )}>
                    {req.type === 'od' ? 'OD' : 'LV'}
                  </span>
                  <div>
                    <p className="text-xs font-medium">{req.studentName}</p>
                    <p className="text-[10px] text-muted-foreground">{req.department} · {format(req.fromDate, 'MMM d')}–{format(req.toDate, 'MMM d, yy')}</p>
                  </div>
                </div>
                <Badge className={cn(
                  'text-[10px] px-1.5',
                  req.status === 'approved' && 'bg-success/10 text-success border-success/20',
                  req.status === 'pending' && 'bg-warning/10 text-warning border-warning/20',
                  req.status === 'rejected' && 'bg-destructive/10 text-destructive border-destructive/20',
                )}>
                  {req.status}
                </Badge>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default Reports;
