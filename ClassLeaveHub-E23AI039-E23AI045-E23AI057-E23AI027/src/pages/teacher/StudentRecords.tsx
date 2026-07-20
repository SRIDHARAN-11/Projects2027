import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { collection, query, where, onSnapshot, getDocs, doc, addDoc, serverTimestamp, Timestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { toast } from 'sonner';
import { format, eachDayOfInterval, getDay, startOfMonth } from 'date-fns';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import {
  ArrowLeft,
  Users,
  CheckCircle2,
  Clock,
  XCircle,
  Search,
  FileText,
  Briefcase,
  Calendar,
  History,
  FileCheck,
  Paperclip,
  Check,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { PageSkeleton } from '@/components/PageSkeleton';
import type { User, LeaveRequest, Holiday, ClassAssignment } from '@/types';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface StudentRecord {
  student: User;
  requests: LeaveRequest[];
  leaveDays: number;
  odDays: number;
  pendingCount: number;
  approvedCount: number;
  rejectedCount: number;
  attendancePct: number;
}

const StudentRecords = () => {
  const { userData, currentUser } = useAuth();
  const navigate = useNavigate();

  // Tab State
  const [activeTab, setActiveTab] = useState<string>('directory');

  // Core Data States
  const [students, setStudents] = useState<User[]>([]);
  const [allRequests, setAllRequests] = useState<LeaveRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [semesterStart, setSemesterStart] = useState<string>(format(startOfMonth(new Date()), 'yyyy-MM-dd'));

  // Class Assignments & Switching
  const [assignments, setAssignments] = useState<ClassAssignment[]>([]);
  const [selectedClass, setSelectedClass] = useState<ClassAssignment | null>(null);
  const [noAssignments, setNoAssignments] = useState(false);

  // Filters
  const [selectedDept, setSelectedDept] = useState<string>('all');
  const [selectedYearFilter, setSelectedYearFilter] = useState<string>('all');

  // Dialog States
  const [historyStudentId, setHistoryStudentId] = useState<string | null>(null);

  // Manual Logging Form States
  const [manualStudentId, setManualStudentId] = useState<string>('');
  const [manualStudentSearch, setManualStudentSearch] = useState<string>('');
  const [manualType, setManualType] = useState<'absent' | 'leave' | 'od'>('leave');
  const [manualDateFrom, setManualDateFrom] = useState<string>(format(new Date(), 'yyyy-MM-dd'));
  const [manualDateTo, setManualDateTo] = useState<string>(format(new Date(), 'yyyy-MM-dd'));
  const [manualReason, setManualReason] = useState<string>('');
  const [manualProofProduced, setManualProofProduced] = useState<boolean>(false);
  const [manualAttachment, setManualAttachment] = useState<File | null>(null);
  const [isSubmittingManual, setIsSubmittingManual] = useState<boolean>(false);

  // Load semester settings and holidays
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

  // Load class assignments for teachers
  useEffect(() => {
    if (!userData || !currentUser || userData.role !== 'teacher') return;

    const fetchAssignments = async () => {
      try {
        const assignQ = query(collection(db, 'classAssignments'), where('advisorId', '==', currentUser.uid));
        const assignSnap = await getDocs(assignQ);
        if (assignSnap.empty) {
          setNoAssignments(true);
          setLoading(false);
          return;
        }
        const list = assignSnap.docs.map(d => ({ id: d.id, ...d.data() }) as ClassAssignment);
        setAssignments(list);
        setSelectedClass(list[0]);
      } catch (err) {
        console.error('Error fetching assignments:', err);
        setLoading(false);
      }
    };
    fetchAssignments();
  }, [userData, currentUser]);

  // Load students based on role and active filters
  useEffect(() => {
    if (!userData || !currentUser) return;

    let studentQuery;

    if (userData.role === 'hod') {
      studentQuery = query(
        collection(db, 'users'),
        where('role', '==', 'student'),
        where('department', '==', userData.department)
      );
    } else if (userData.role === 'teacher') {
      if (noAssignments || !selectedClass) {
        return;
      }
      studentQuery = query(
        collection(db, 'users'),
        where('role', '==', 'student'),
        where('department', '==', selectedClass.department),
        where('year', '==', selectedClass.year)
      );
    } else if (userData.role === 'admin') {
      studentQuery = query(
        collection(db, 'users'),
        where('role', '==', 'student')
      );
    } else {
      setLoading(false);
      return;
    }

    const unsubStudents = onSnapshot(studentQuery, (snap) => {
      setStudents(snap.docs.map(d => ({
        uid: d.id,
        ...d.data(),
        createdAt: d.data().createdAt?.toDate?.() || new Date()
      }) as User));
    }, () => setLoading(false));

    return () => {
      unsubStudents();
    };
  }, [userData, currentUser, selectedClass, noAssignments]);

  // Load leave requests
  useEffect(() => {
    if (!userData) return;

    const unsubRequests = onSnapshot(
      query(collection(db, 'leaveRequests'),
        userData.role === 'hod'
          ? where('department', '==', userData.department)
          : where('department', '!=', '')
      ),
      (snap) => {
        setAllRequests(snap.docs.map(d => {
          const data = d.data();
          return {
            id: d.id,
            ...data,
            fromDate: data.fromDate?.toDate() || new Date(),
            toDate: data.toDate?.toDate() || new Date(),
            createdAt: data.createdAt?.toDate() || new Date(),
            updatedAt: data.updatedAt?.toDate() || new Date(),
          } as LeaveRequest;
        }));
        setLoading(false);
      },
      () => setLoading(false)
    );

    return unsubRequests;
  }, [userData]);

  const countDays = (requests: LeaveRequest[], type: 'leave' | 'od', status: 'approved') => {
    return requests.filter(r => r.type === type && r.status === status).reduce((acc, r) => {
      try {
        return acc + eachDayOfInterval({ start: r.fromDate, end: r.toDate })
          .filter(d => getDay(d) !== 0 && getDay(d) !== 6).length;
      }
      catch (_) { return acc; }
    }, 0);
  };

  // Compile student records with computed attendance
  const records: StudentRecord[] = useMemo(() => {
    const semStart = new Date(semesterStart);
    const today = new Date();

    return students.map(student => {
      const reqs = allRequests.filter(r => r.studentId === student.uid);
      const leaveDays = countDays(reqs, 'leave', 'approved');
      const odDays = countDays(reqs, 'od', 'approved');

      let workingDays = 0;
      let absentDays = 0;
      try {
        if (today >= semStart) {
          const allDays = eachDayOfInterval({ start: semStart, end: today });
          workingDays = allDays.filter(d => {
            const dow = getDay(d);
            const dateKey = format(d, 'yyyy-MM-dd');
            return dow !== 0 && dow !== 6 && !holidays.some(h => h.date === dateKey);
          }).length;

          absentDays = reqs.filter(r => r.type === 'leave' && r.status === 'approved').reduce((acc, r) => {
            try {
              return acc + eachDayOfInterval({ start: r.fromDate, end: r.toDate })
                .filter(d => d >= semStart && d <= today && getDay(d) !== 0 && getDay(d) !== 6 && !holidays.some(h => h.date === format(d, 'yyyy-MM-dd'))).length;
            } catch { return acc; }
          }, 0);
        }
      } catch {}

      const attendancePct = workingDays > 0 ? Math.max(0, Math.round(((workingDays - absentDays) / workingDays) * 100)) : 100;

      return {
        student,
        requests: reqs,
        leaveDays,
        odDays,
        pendingCount: reqs.filter(r => r.status === 'pending').length,
        approvedCount: reqs.filter(r => r.status === 'approved').length,
        rejectedCount: reqs.filter(r => r.status === 'rejected').length,
        attendancePct,
      };
    });
  }, [students, allRequests, holidays, semesterStart]);

  // Apply filters and sort lexicographically (A-Z) by name
  const filtered = useMemo(() => {
    let result = records;

    if (userData?.role === 'admin' && selectedDept !== 'all') {
      result = result.filter(r => r.student.department === selectedDept);
    }
    if (selectedYearFilter !== 'all') {
      result = result.filter(r => r.student.year === selectedYearFilter);
    }
    if (search) {
      result = result.filter(r =>
        r.student.name.toLowerCase().includes(search.toLowerCase()) ||
        r.student.sinNumber?.toLowerCase().includes(search.toLowerCase())
      );
    }

    // Sort lexicographically by student name
    return [...result].sort((a, b) => a.student.name.localeCompare(b.student.name));
  }, [records, search, selectedDept, selectedYearFilter, userData]);

  // Search students matching input for manual logger picker
  const pickerStudents = useMemo(() => {
    let list = records.map(r => r.student);
    if (manualStudentSearch) {
      const q = manualStudentSearch.toLowerCase();
      list = list.filter(s =>
        s.name.toLowerCase().includes(q) ||
        (s.sinNumber && s.sinNumber.toLowerCase().includes(q))
      );
    }
    return list.sort((a, b) => a.name.localeCompare(b.name));
  }, [records, manualStudentSearch]);

  // Action: Submit manual logging form
  const handleManualLogging = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !userData) {
      toast.error('You must be logged in to record logs.');
      return;
    }
    if (!manualStudentId) {
      toast.error('Please select a student first.');
      return;
    }

    const fromDate = new Date(manualDateFrom);
    const toDate = new Date(manualDateTo);

    if (isNaN(fromDate.getTime()) || isNaN(toDate.getTime())) {
      toast.error('Please enter valid dates.');
      return;
    }

    if (fromDate > toDate) {
      toast.error('Start date cannot be after end date.');
      return;
    }

    const targetRecord = records.find(r => r.student.uid === manualStudentId);
    if (!targetRecord) {
      toast.error('Selected student profile could not be found.');
      return;
    }

    setIsSubmittingManual(true);

    try {
      let attachmentUrl = '';
      if (manualProofProduced && manualAttachment) {
        attachmentUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.readAsDataURL(manualAttachment);
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = (error) => reject(error);
        });

        if (attachmentUrl.length > 1000000) {
          throw new Error('Verification document is too large. Please upload a file smaller than 700KB.');
        }
      }

      const type = manualType === 'od' ? 'od' : 'leave';
      const subType = manualType;

      // Log request
      const leaveDocRef = await addDoc(collection(db, 'leaveRequests'), {
        studentId: targetRecord.student.uid,
        studentName: targetRecord.student.name,
        department: targetRecord.student.department,
        year: targetRecord.student.year || '',
        fromDate: Timestamp.fromDate(fromDate),
        toDate: Timestamp.fromDate(toDate),
        reason: manualReason || `Direct logging: marked ${manualType} by ${userData.name}`,
        type,
        subType,
        status: 'approved',
        attachmentUrl,
        actedBy: currentUser.uid,
        actedByName: userData.name,
        actedByRole: userData.role,
        comment: 'Recorded directly by faculty member.',
        markedByStaff: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });

      // Log attendance
      await addDoc(collection(db, 'attendance'), {
        studentId: targetRecord.student.uid,
        studentName: targetRecord.student.name,
        status: manualType === 'od' ? 'od' : 'leave',
        requestId: leaveDocRef.id,
        date: serverTimestamp(),
        recordedBy: currentUser.uid,
        comment: `Direct entry: marked ${manualType} by ${userData.role} (${userData.name}).`
      });

      // Send Push notification
      await addDoc(collection(db, 'notifications'), {
        userId: targetRecord.student.uid,
        title: `Attendance Marked by ${userData.role === 'admin' ? 'Admin' : userData.role === 'hod' ? 'HOD' : 'Advisor'}`,
        message: `You have been marked as ${manualType === 'absent' ? 'Absent' : manualType === 'leave' ? 'On Leave' : 'On Duty'} from ${manualDateFrom} to ${manualDateTo} by ${userData.name}.`,
        type: 'request_status',
        read: false,
        timestamp: serverTimestamp()
      });

      toast.success(`Successfully logged ${manualType.toUpperCase()} for ${targetRecord.student.name}.`);

      // Reset Form
      setManualReason('');
      setManualAttachment(null);
      setManualProofProduced(false);
      setManualStudentId('');
      setManualStudentSearch('');
      setActiveTab('directory');
    } catch (err: any) {
      console.error('Error in manual logging:', err);
      toast.error(`Failed to log: ${err.message || err}`);
    } finally {
      setIsSubmittingManual(false);
    }
  };

  const selectedHistoryRecord = useMemo(() => {
    return records.find(r => r.student.uid === historyStudentId);
  }, [records, historyStudentId]);

  if (loading) return <PageSkeleton />;

  if (noAssignments) {
    return (
      <div className="max-w-2xl mx-auto pb-8 space-y-5">
        <button
          onClick={() => navigate(-1)}
          className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </button>
        <Card>
          <CardContent className="p-8 text-center">
            <Users className="h-12 w-12 mx-auto text-muted-foreground/40 mb-3" />
            <p className="font-medium text-foreground mb-1">No Class Assignments</p>
            <p className="text-sm text-muted-foreground">
              You haven't been assigned to any class yet. Please contact your admin to get assigned as a Class Advisor.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto pb-8 space-y-5">
      <button
        onClick={() => navigate(-1)}
        className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors"
      >
        <ArrowLeft className="h-4 w-4" />
        Back
      </button>

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-accent/10">
            <Users className="h-5 w-5 text-accent" />
          </div>
          <div>
            <h1 className="text-xl font-bold">Student Records & Entries</h1>
            <p className="text-sm text-muted-foreground">
              {userData?.role === 'admin' ? 'Global Administration' : userData?.department} · {students.length} student{students.length !== 1 ? 's' : ''}
            </p>
          </div>
        </div>

        {/* Teacher Class Switcher */}
        {userData?.role === 'teacher' && assignments.length > 1 && (
          <div className="flex items-center gap-2 bg-card border border-border px-3 py-1.5 rounded-lg shadow-sm">
            <span className="text-xs font-semibold text-muted-foreground">Class:</span>
            <select
              value={selectedClass?.id}
              onChange={e => setSelectedClass(assignments.find(a => a.id === e.target.value) || null)}
              className="text-xs bg-transparent outline-none font-bold border-0 focus:ring-0 p-0 text-foreground cursor-pointer"
            >
              {assignments.map(a => (
                <option key={a.id} value={a.id}>{a.department} · Year {a.year}</option>
              ))}
            </select>
          </div>
        )}
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="grid grid-cols-2 max-w-sm mb-4">
          <TabsTrigger value="directory" className="text-xs">Roster Directory</TabsTrigger>
          <TabsTrigger value="manual" className="text-xs">Manual Entry</TabsTrigger>
        </TabsList>

        <TabsContent value="directory" className="space-y-4">
          {/* Search & Filters */}
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by name or SIN..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="pl-10 h-10 text-xs"
              />
            </div>
            
            <div className="flex gap-2">
              {/* Year Filter */}
              <select
                value={selectedYearFilter}
                onChange={e => setSelectedYearFilter(e.target.value)}
                className="border border-input bg-card text-foreground rounded-lg px-3 text-xs min-w-[110px] h-10 focus:ring-1 focus:ring-accent outline-none cursor-pointer font-medium"
              >
                <option value="all">All Years</option>
                <option value="1">Year 1</option>
                <option value="2">Year 2</option>
                <option value="3">Year 3</option>
                <option value="4">Year 4</option>
              </select>

              {/* Admin Department Filter */}
              {userData?.role === 'admin' && (
                <select
                  value={selectedDept}
                  onChange={e => setSelectedDept(e.target.value)}
                  className="border border-input bg-card text-foreground rounded-lg px-3 text-xs min-w-[130px] h-10 focus:ring-1 focus:ring-accent outline-none cursor-pointer font-medium"
                >
                  <option value="all">All Depts</option>
                  {Array.from(new Set(students.map(s => s.department).filter(Boolean))).map(d => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {/* Lexicographically Sorted Directory Table */}
          {filtered.length === 0 ? (
            <Card className="border-0 shadow-sm">
              <CardContent className="p-8 text-center">
                <Users className="h-12 w-12 mx-auto text-muted-foreground/40 mb-3" />
                <p className="text-muted-foreground text-sm font-medium">No students found matching filters</p>
              </CardContent>
            </Card>
          ) : (
            <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader className="bg-muted/30">
                    <TableRow>
                      <TableHead className="text-xs font-bold uppercase tracking-wider text-muted-foreground py-3">Student Name</TableHead>
                      <TableHead className="text-xs font-bold uppercase tracking-wider text-muted-foreground py-3">Roll No (SIN)</TableHead>
                      <TableHead className="text-xs font-bold uppercase tracking-wider text-muted-foreground py-3">Class Description</TableHead>
                      <TableHead className="text-xs font-bold uppercase tracking-wider text-muted-foreground py-3 text-center">Attendance %</TableHead>
                      <TableHead className="text-xs font-bold uppercase tracking-wider text-muted-foreground py-3 text-center">Leaves / ODs</TableHead>
                      <TableHead className="text-xs font-bold uppercase tracking-wider text-muted-foreground py-3 text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filtered.map((record) => (
                      <TableRow key={record.student.uid} className="hover:bg-muted/10 transition-colors">
                        <TableCell className="py-3.5">
                          <div className="flex items-center gap-2.5">
                            <div className={cn(
                              'w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0',
                              record.attendancePct >= 75 ? 'bg-success/10 text-success' : 'bg-destructive/10 text-destructive'
                            )}>
                              {record.student.name.charAt(0).toUpperCase()}
                            </div>
                            <span className="font-semibold text-xs text-foreground">{record.student.name}</span>
                          </div>
                        </TableCell>
                        <TableCell className="py-3.5 text-xs text-muted-foreground">
                          {record.student.sinNumber || record.student.email}
                        </TableCell>
                        <TableCell className="py-3.5 text-xs text-muted-foreground">
                          {record.student.department} {record.student.year && `· Yr ${record.student.year}`}
                        </TableCell>
                        <TableCell className="py-3.5 text-center">
                          <span className={cn(
                            'text-xs font-bold px-2 py-0.5 rounded-full',
                            record.attendancePct >= 75 ? 'bg-success/15 text-success' : 'bg-destructive/15 text-destructive'
                          )}>
                            {record.attendancePct}%
                          </span>
                        </TableCell>
                        <TableCell className="py-3.5 text-center text-xs text-muted-foreground">
                          <span className="font-medium text-foreground">{record.leaveDays} L</span> · <span>{record.odDays} OD</span>
                        </TableCell>
                        <TableCell className="py-3.5 text-right space-x-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            className="text-[10px] h-8 px-2.5 font-medium border-border hover:bg-muted bg-card"
                            onClick={() => {
                              setManualStudentId(record.student.uid);
                              setManualStudentSearch(record.student.name);
                              setActiveTab('manual');
                            }}
                          >
                            <FileCheck className="h-3.5 w-3.5 mr-1 text-primary" />
                            Log Leave
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            className="text-[10px] h-8 px-2.5 font-medium border-border hover:bg-muted bg-card"
                            onClick={() => setHistoryStudentId(record.student.uid)}
                          >
                            <History className="h-3.5 w-3.5 mr-1 text-accent" />
                            History
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}
        </TabsContent>

        <TabsContent value="manual">
          <Card className="border-0 shadow-sm">
            <CardHeader className="py-4 border-b border-border bg-card">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <FileCheck className="h-4.5 w-4.5 text-primary" />
                <span>Manual Leave & OD Logger</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="p-5">
              <form onSubmit={handleManualLogging} className="space-y-4">
                {/* Searchable Student Picker */}
                <div className="space-y-2">
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Select Student</label>
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                    <Input
                      placeholder="Type name or roll number to search..."
                      value={manualStudentSearch}
                      onChange={e => {
                        setManualStudentSearch(e.target.value);
                        setManualStudentId(''); // Unselect if typing
                      }}
                      className="pl-9 text-xs h-9"
                    />
                  </div>
                  {/* Matching List */}
                  {!manualStudentId && manualStudentSearch.trim().length > 0 && (
                    <div className="border border-border rounded-lg max-h-36 overflow-y-auto bg-card divide-y divide-border/60 shadow-inner">
                      {pickerStudents.length === 0 ? (
                        <p className="text-xs text-muted-foreground text-center py-3">No matching students found</p>
                      ) : (
                        pickerStudents.map(student => (
                          <button
                            key={student.uid}
                            type="button"
                            className="w-full text-left p-2.5 hover:bg-muted/30 text-xs font-medium flex items-center justify-between transition-colors"
                            onClick={() => {
                              setManualStudentId(student.uid);
                              setManualStudentSearch(student.name);
                            }}
                          >
                            <span>{student.name} ({student.sinNumber || student.email})</span>
                            <span className="text-[10px] text-muted-foreground font-normal">{student.department} · Yr {student.year || 'N/A'}</span>
                          </button>
                        ))
                      )}
                    </div>
                  )}

                  {manualStudentId && (
                    <div className="flex items-center justify-between p-2.5 bg-success/10 border border-success/20 rounded-lg animate-in fade-in duration-200">
                      <div className="flex items-center gap-1.5">
                        <Check className="h-4 w-4 text-success" />
                        <span className="text-xs font-semibold text-success">
                          Selected Student: {manualStudentSearch}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setManualStudentId('');
                          setManualStudentSearch('');
                        }}
                        className="text-[10px] text-muted-foreground hover:text-foreground font-semibold underline"
                      >
                        Clear selection
                      </button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* Entry Type */}
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Entry Type</label>
                    <select
                      value={manualType}
                      onChange={e => setManualType(e.target.value as any)}
                      className="w-full text-xs border border-input bg-card text-foreground rounded-lg p-2 h-9 focus:ring-1 focus:ring-accent outline-none cursor-pointer"
                    >
                      <option value="leave">Excused Leave</option>
                      <option value="od">On Duty (OD)</option>
                      <option value="absent">Absent (Unexcused)</option>
                    </select>
                  </div>

                  {/* From Date */}
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">From Date</label>
                    <input
                      type="date"
                      value={manualDateFrom}
                      onChange={e => setManualDateFrom(e.target.value)}
                      className="w-full text-xs border border-input bg-card text-foreground rounded-lg p-2 h-9 focus:ring-1 focus:ring-accent outline-none"
                    />
                  </div>

                  {/* To Date */}
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">To Date</label>
                    <input
                      type="date"
                      value={manualDateTo}
                      onChange={e => setManualDateTo(e.target.value)}
                      className="w-full text-xs border border-input bg-card text-foreground rounded-lg p-2 h-9 focus:ring-1 focus:ring-accent outline-none"
                    />
                  </div>
                </div>

                {/* Reason Input */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Reason / Comment</label>
                  <Input
                    placeholder="e.g. Representing college in Symposium, Medical checkup, Sports event, family emergency..."
                    value={manualReason}
                    onChange={e => setManualReason(e.target.value)}
                    className="text-xs h-9"
                    required
                  />
                </div>

                {/* Document Upload Toggle */}
                <div className="space-y-3 pt-2">
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      id="proof-produced"
                      checked={manualProofProduced}
                      onChange={e => {
                        setManualProofProduced(e.target.checked);
                        if (!e.target.checked) setManualAttachment(null);
                      }}
                      className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary cursor-pointer"
                    />
                    <label htmlFor="proof-produced" className="text-xs font-medium text-foreground cursor-pointer">
                      Official proof/documentation was produced
                    </label>
                  </div>

                  {manualProofProduced && (
                    <div className="border border-dashed border-border rounded-lg p-3 bg-muted/10 animate-in slide-in-from-top duration-250">
                      <label className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide block mb-1.5">
                        Attach Evidence Document (PDF or Image)
                      </label>
                      <input
                        type="file"
                        accept="image/*,application/pdf"
                        onChange={e => setManualAttachment(e.target.files?.[0] || null)}
                        className="text-xs text-muted-foreground file:mr-3 file:py-1 file:px-2 file:rounded-md file:border-0 file:text-[10px] file:font-semibold file:bg-primary/10 file:text-primary hover:file:bg-primary/20 cursor-pointer"
                      />
                    </div>
                  )}
                </div>

                {/* Submit button */}
                <div className="flex justify-end pt-2">
                  <Button
                    type="submit"
                    size="sm"
                    disabled={isSubmittingManual || !manualStudentId}
                    className="text-xs h-10 px-5 shadow-sm font-semibold"
                  >
                    {isSubmittingManual ? 'Logging...' : 'Record Leave Record'}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* History Dialog */}
      <Dialog open={historyStudentId !== null} onOpenChange={() => setHistoryStudentId(null)}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          {selectedHistoryRecord && (
            <div className="space-y-4">
              <DialogHeader>
                <DialogTitle className="text-sm font-bold flex items-center justify-between">
                  <span>Leave History for {selectedHistoryRecord.student.name}</span>
                  <span className={cn(
                    "text-xs px-2 py-0.5 rounded-full font-semibold",
                    selectedHistoryRecord.attendancePct >= 75 ? "bg-success/15 text-success" : "bg-destructive/15 text-destructive"
                  )}>
                    {selectedHistoryRecord.attendancePct}% Attendance
                  </span>
                </DialogTitle>
              </DialogHeader>

              {/* Statistics Overview */}
              <div className="grid grid-cols-4 gap-2 text-center text-xs border border-border p-3 rounded-lg bg-muted/20">
                <div>
                  <p className="font-bold text-primary text-sm">{selectedHistoryRecord.requests.filter(r => r.type === 'leave').length}</p>
                  <p className="text-[10px] text-muted-foreground uppercase font-medium">Leaves</p>
                </div>
                <div>
                  <p className="font-bold text-accent text-sm">{selectedHistoryRecord.requests.filter(r => r.type === 'od').length}</p>
                  <p className="text-[10px] text-muted-foreground uppercase font-medium">ODs</p>
                </div>
                <div>
                  <p className="font-bold text-destructive text-sm">{selectedHistoryRecord.leaveDays}</p>
                  <p className="text-[10px] text-muted-foreground uppercase font-medium">Leave Days</p>
                </div>
                <div>
                  <p className="font-bold text-success text-sm">{selectedHistoryRecord.odDays}</p>
                  <p className="text-[10px] text-muted-foreground uppercase font-medium">OD Days</p>
                </div>
              </div>

              {/* Request List */}
              <div className="space-y-2.5">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Detailed Request History</p>
                {selectedHistoryRecord.requests.length === 0 ? (
                  <p className="text-xs text-muted-foreground text-center py-4 italic border border-dashed rounded-lg">No history logs recorded.</p>
                ) : (
                  <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                    {selectedHistoryRecord.requests
                      .sort((a, b) => b.fromDate.getTime() - a.fromDate.getTime())
                      .map(req => (
                        <div key={req.id} className="flex items-center justify-between border border-border rounded-lg p-3 hover:bg-muted/10 transition-colors">
                          <div className="flex items-center gap-3">
                            <span className={cn(
                              'text-[10px] px-2 py-0.5 rounded font-semibold flex items-center gap-1',
                              req.type === 'od' ? 'bg-accent/15 text-accent' : 'bg-primary/15 text-primary'
                            )}>
                              {req.type === 'od' ? <Briefcase className="h-3 w-3" /> : <FileText className="h-3 w-3" />}
                              {req.type.toUpperCase()}
                            </span>
                            <div>
                              <p className="text-xs font-semibold">
                                {format(req.fromDate, 'MMM d')} – {format(req.toDate, 'MMM d, yyyy')}
                              </p>
                              <p className="text-[10px] text-muted-foreground line-clamp-1 italic">{req.reason}</p>
                              {req.markedByStaff && (
                                <span className="text-[9px] text-primary/70 font-semibold uppercase tracking-wider block mt-0.5">
                                  Logged directly by {req.actedByName || 'Advisor'}
                                </span>
                              )}
                            </div>
                          </div>
                          
                          <div className="flex items-center gap-2">
                            {req.attachmentUrl && (
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-7 text-[9px] px-2"
                                onClick={() => {
                                  const w = window.open('about:blank');
                                  if (req.attachmentUrl?.startsWith('data:application/pdf')) {
                                    w?.document.write(`
                                      <html>
                                        <body style="margin:0; padding:0; overflow:hidden;">
                                          <iframe width='100%' height='100%' style="border:none;" src='${req.attachmentUrl}'></iframe>
                                        </body>
                                      </html>
                                    `);
                                  } else {
                                    w?.document.write(`
                                      <html>
                                        <body style="margin:0; background:#f4f4f4; display:flex; justify-content:center; align-items:center; min-height:100vh;">
                                          <img src="${req.attachmentUrl}" style="max-width:98%; border-radius:8px; box-shadow:0 4px 12px rgba(0,0,0,0.1);" />
                                        </body>
                                      </html>
                                    `);
                                  }
                                }}
                              >
                                <Paperclip className="h-3 w-3 mr-0.5" />
                                Proof
                              </Button>
                            )}
                            <Badge className={cn(
                              'text-[10px] px-2',
                              req.status === 'approved' && 'bg-success/15 text-success hover:bg-success/20 border-0',
                              req.status === 'pending' && 'bg-warning/15 text-warning hover:bg-warning/20 border-0',
                              req.status === 'rejected' && 'bg-destructive/15 text-destructive hover:bg-destructive/20 border-0',
                            )}>
                              {req.status}
                            </Badge>
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </div>

              <div className="flex justify-end pt-3">
                <Button variant="outline" size="sm" onClick={() => setHistoryStudentId(null)} className="text-xs h-9">
                  Close History
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default StudentRecords;
