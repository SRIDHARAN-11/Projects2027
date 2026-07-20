import { useEffect, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useRequests } from '@/hooks/useRequests';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import { formatFirebaseError } from '@/lib/errorFormatter';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { collection, onSnapshot, doc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import {
  Loader2,
  Paperclip,
  ArrowLeft,
  FileText,
  Briefcase,
  CalendarDays,
  Calendar as CalendarIcon,
  XCircle
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { RequestType, LeavePolicy, Holiday } from '@/types';
import { Calendar } from '@/components/ui/calendar';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { format, eachDayOfInterval, getDay, startOfMonth, startOfDay, isWeekend, areIntervalsOverlapping } from 'date-fns';

type DateMode = 'range' | 'single';

const NewRequest = () => {
  const [requestType, setRequestType] = useState<RequestType>('leave');
  const [dateMode, setDateMode] = useState<DateMode>('range');
  
  // Date states as actual Date objects for shadcn Calendar
  const [startDate, setStartDate] = useState<Date | undefined>(undefined);
  const [endDate, setEndDate] = useState<Date | undefined>(undefined);
  const [singleDate, setSingleDate] = useState<Date | undefined>(undefined);
  
  const [reason, setReason] = useState('');
  const [attachment, setAttachment] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  
  const [policies, setPolicies] = useState<LeavePolicy[]>([]);
  const [subType, setSubType] = useState<string>('');
  const [semesterConfig, setSemesterConfig] = useState<{ start: string; threshold: number }>({ 
    start: format(startOfMonth(new Date()), 'yyyy-MM-dd'), 
    threshold: 75 
  });
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [settingsLoading, setSettingsLoading] = useState(true);

  useEffect(() => {
    const unsubP = onSnapshot(collection(db, 'leavePolicies'), snap => {
      setPolicies(snap.docs.map(d => ({ id: d.id, ...d.data() }) as LeavePolicy));
    });
    const unsubH = onSnapshot(collection(db, 'holidays'), snap => {
      setHolidays(snap.docs.map(d => ({ id: d.id, ...d.data() }) as Holiday));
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
    return () => { unsubP(); unsubH(); unsubS(); };
  }, []);

  const { createRequest, requests } = useRequests();
  const approved = requests.filter(r => r.status === 'approved');

  const attendanceStats = useMemo(() => {
    try {
      const semStart = new Date(semesterConfig.start);
      const today = new Date();
      if (today < semStart) return { pct: 100 };

      const workingDays = eachDayOfInterval({ start: semStart, end: today }).filter(d => {
        const dow = getDay(d);
        const dateKey = format(d, 'yyyy-MM-dd');
        return dow !== 0 && dow !== 6 && !holidays.some(h => h.date === dateKey);
      });

      const absentDays = approved.filter(r => r.type === 'leave').reduce((acc, r) => {
        try {
          return acc + eachDayOfInterval({ start: r.fromDate, end: r.toDate })
            .filter(d => d >= semStart && d <= today && getDay(d) !== 0 && getDay(d) !== 6 && !holidays.some(h => h.date === format(d, 'yyyy-MM-dd'))).length;
        } catch (_) { return acc; }
      }, 0);

      return { pct: workingDays.length > 0 ? Math.round(((workingDays.length - absentDays) / workingDays.length) * 100) : 100 };
    } catch (_) { return { pct: 100 }; }
  }, [semesterConfig, approved, holidays]);

  const isLowAttendance = attendanceStats.pct < semesterConfig.threshold;

  // Filter policies based on attendance and availability
  const filteredPolicies = useMemo(() => {
    // If low attendance, ONLY allow emergency leave
    if (isLowAttendance) {
      return policies.filter(p => p.label.toLowerCase().includes('emergency'));
    }
    // If good attendance, hide emergency leave
    return policies.filter(p => !p.label.toLowerCase().includes('emergency'));
  }, [policies, isLowAttendance]);

  useEffect(() => {
    if (filteredPolicies.length > 0 && !subType) {
      setSubType(filteredPolicies[0].type);
    }
  }, [filteredPolicies]);
  const navigate = useNavigate();

  // Sanitize text input to prevent XSS
  const sanitize = (text: string) => text.replace(/<[^>]*>/g, '').trim();

  const today = startOfDay(new Date());

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const from = dateMode === 'single' ? singleDate : startDate;
    const to   = dateMode === 'single' ? singleDate : endDate;
    const cleanReason = sanitize(reason);

    if (!from || !to || !cleanReason || (requestType === 'leave' && !subType)) {
      toast.error('Missing Information', { description: 'Please fill in all required fields.' });
      return;
    }

    if (to < from) {
      toast.error('Invalid Dates', { description: 'End date cannot be before start date.' });
      return;
    }

    // Block past dates
    if (from < today) {
      toast.error('Invalid Date', { description: 'You cannot submit a request for past dates.' });
      return;
    }

    // Check for overlapping requests
    const hasOverlap = requests.some(r => {
      if (r.status === 'rejected') return false;
      try {
        return areIntervalsOverlapping(
          { start: from, end: to },
          { start: r.fromDate, end: r.toDate },
          { inclusive: true }
        );
      } catch { return false; }
    });

    if (hasOverlap) {
      toast.error('Overlapping Request', { description: 'You already have a pending or approved request for these dates.' });
      return;
    }

    setLoading(true);
    try {
      await createRequest(from, to, cleanReason, requestType, attachment || undefined, requestType === 'od' ? '' : subType);
      toast.success('Request Submitted ✓', {
        description: `Your ${requestType === 'od' ? 'On Duty' : 'Leave'} request has been submitted.`,
      });
      navigate('/my-requests');
    } catch (error: unknown) {
      const formattedError = formatFirebaseError(error as any);
      toast.error(formattedError.title, {
        description: formattedError.description,
      });
    } finally {
      setLoading(false);
    }
  };

  const isOD = requestType === 'od';

  return (
    <div className="max-w-lg mx-auto pb-8">
      <button
        onClick={() => navigate(-1)}
        className="flex items-center gap-2 text-muted-foreground hover:text-foreground mb-4 transition-colors"
      >
        <ArrowLeft className="h-4 w-4" />
        Back
      </button>

      {/* Request Type Selector */}
      <div className="grid grid-cols-2 gap-2 mb-5 p-1 bg-muted rounded-xl">
        <button
          type="button"
          onClick={() => setRequestType('leave')}
          className={cn(
            'flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-sm font-medium transition-all',
            !isOD ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          <FileText className="h-4 w-4" />
          Leave
        </button>
        <button
          type="button"
          onClick={() => setRequestType('od')}
          className={cn(
            'flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-sm font-medium transition-all',
            isOD ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          <Briefcase className="h-4 w-4" />
          On Duty
        </button>
      </div>

      <Card className="border-0 shadow-lg overflow-hidden">
        {/* Card Header */}
        <CardHeader className={cn('p-5 pb-4', isOD ? 'bg-accent/10' : 'gradient-primary')}>
          <div className="flex items-center gap-3">
            <div className={cn('inline-flex items-center justify-center w-10 h-10 rounded-xl', isOD ? 'bg-accent/20' : 'bg-white/20')}>
              {isOD
                ? <Briefcase className="h-5 w-5 text-accent" />
                : <FileText className="h-5 w-5 text-primary-foreground" />}
            </div>
            <div>
              <h2 className={cn('font-bold text-lg', isOD ? 'text-foreground' : 'text-primary-foreground')}>
                {isOD ? 'On Duty Request' : 'Leave Request'}
              </h2>
              <p className={cn('text-xs', isOD ? 'text-muted-foreground' : 'text-primary-foreground/75')}>
                {isOD ? 'For industrial visits, workshops, events, etc.' : 'For medical, personal or other leave reasons'}
              </p>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-5">
          <form onSubmit={handleSubmit} className="space-y-5">

            {/* Date Mode Toggle */}
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <CalendarDays className="h-4 w-4 text-muted-foreground" />
                <Label className="text-sm font-medium">Date selection</Label>
              </div>

              {/* From / To | On switcher */}
              <div className="flex p-1 bg-muted rounded-lg w-fit">
                <button
                  type="button"
                  onClick={() => setDateMode('range')}
                  className={cn(
                    'px-4 py-1.5 rounded-md text-xs font-medium transition-all',
                    dateMode === 'range'
                      ? 'bg-background shadow-sm text-foreground'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  From / To
                </button>
                <button
                  type="button"
                  onClick={() => setDateMode('single')}
                  className={cn(
                    'px-4 py-1.5 rounded-md text-xs font-medium transition-all',
                    dateMode === 'single'
                      ? 'bg-background shadow-sm text-foreground'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  On (Single Day)
                </button>
              </div>

              {/* Date pickers */}
              {dateMode === 'range' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">From *</Label>
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button
                          variant="outline"
                          className={cn(
                            "w-full justify-start text-left font-normal",
                            !startDate && "text-muted-foreground"
                          )}
                        >
                          <CalendarIcon className="mr-2 h-4 w-4" />
                          {startDate ? format(startDate, "PPP") : <span>Pick a date</span>}
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0" align="start">
                        <Calendar
                          mode="single"
                          selected={startDate}
                          onSelect={setStartDate}
                          disabled={(date) => date < today}
                          initialFocus
                        />
                      </PopoverContent>
                    </Popover>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">To *</Label>
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button
                          variant="outline"
                          className={cn(
                            "w-full justify-start text-left font-normal",
                            !endDate && "text-muted-foreground"
                          )}
                        >
                          <CalendarIcon className="mr-2 h-4 w-4" />
                          {endDate ? format(endDate, "PPP") : <span>Pick a date</span>}
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0" align="start">
                        <Calendar
                          mode="single"
                          selected={endDate}
                          onSelect={setEndDate}
                          disabled={(date) => date < today || !!(startDate && date < startDate)}
                          initialFocus
                        />
                      </PopoverContent>
                    </Popover>
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Date *</Label>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        variant="outline"
                        className={cn(
                          "w-full justify-start text-left font-normal",
                          !singleDate && "text-muted-foreground"
                        )}
                      >
                        <CalendarIcon className="mr-2 h-4 w-4" />
                        {singleDate ? format(singleDate, "PPP") : <span>Pick a date</span>}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <Calendar
                        mode="single"
                        selected={singleDate}
                        onSelect={setSingleDate}
                        disabled={(date) => date < today}
                        initialFocus
                      />
                    </PopoverContent>
                  </Popover>
                </div>
              )}
            </div>

            {/* Attendance Alert */}
            {isLowAttendance && (
              <div className="p-3 bg-destructive/10 border border-destructive/20 rounded-lg space-y-1">
                <p className="text-xs font-bold text-destructive flex items-center gap-1">
                  <XCircle className="h-3 w-3" /> Low Attendance Restricted
                </p>
                <p className="text-[10px] text-destructive/80 leading-relaxed">
                  Your attendance is {attendanceStats.pct}%, which is below the {semesterConfig.threshold}% requirement. 
                  You are restricted to <strong>Emergency Leave</strong> only.
                </p>
              </div>
            )}

            {/* Leave SubType Selector */}
            {!isOD && filteredPolicies.length > 0 && (
              <div className="space-y-2">
                <Label>Leave Category *</Label>
                <Select value={subType} onValueChange={setSubType}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select type" />
                  </SelectTrigger>
                  <SelectContent>
                    {filteredPolicies.map(p => (
                      <SelectItem key={p.id} value={p.type}>{p.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* Reason */}
            <div className="space-y-2">
              <Label htmlFor="reason">
                {isOD ? 'Purpose / Event Details *' : 'Reason *'}
              </Label>
              <Textarea
                id="reason"
                placeholder={
                  isOD
                    ? 'Describe the event, venue, purpose, and relevant details...'
                    : 'Please provide a detailed reason for your leave...'
                }
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="min-h-[110px] resize-none"
                required
              />
            </div>

            {/* Attachment */}
            <div className="space-y-2">
              <Label htmlFor="attachment">
                {isOD ? 'Supporting Document (Optional)' : 'Medical Certificate / Attachment (Optional)'}
              </Label>
              <Input
                id="attachment"
                type="file"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    if (file.size > 5 * 1024 * 1024) {
                      toast.error('File too large', { description: 'Attachment must be less than 5 MB.' });
                      e.target.value = '';
                      setAttachment(null);
                      return;
                    }
                    setAttachment(file);
                  } else {
                    setAttachment(null);
                  }
                }}
                className="cursor-pointer"
                accept="image/*,.pdf,.doc,.docx"
              />
              {attachment && (
                <div className="p-3 bg-muted rounded-lg border text-sm space-y-2">
                  <p className="flex items-center gap-2 font-medium">
                    <Paperclip className="h-3 w-3 shrink-0" />
                    <span className="truncate">{attachment.name}</span>
                    <span className="ml-auto text-xs text-muted-foreground shrink-0">
                      {(attachment.size / 1024 / 1024).toFixed(2)} MB
                    </span>
                  </p>
                  {attachment.type.startsWith('image/') && (
                    <div className="w-full h-32 rounded-md overflow-hidden bg-background border">
                      <img src={URL.createObjectURL(attachment)} alt="Preview" className="object-contain w-full h-full" />
                    </div>
                  )}
                </div>
              )}
            </div>

            <Button
              type="submit"
              className={cn('w-full', isOD && 'bg-accent hover:bg-accent/90 text-accent-foreground')}
              size="lg"
              disabled={loading}
            >
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Submitting...
                </>
              ) : (
                `Submit ${isOD ? 'On Duty' : 'Leave'} Request`
              )}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
};

export default NewRequest;
