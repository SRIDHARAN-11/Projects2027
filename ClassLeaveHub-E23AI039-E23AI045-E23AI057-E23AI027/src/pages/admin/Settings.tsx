import { useState, useEffect, useRef } from 'react';
import * as XLSX from 'xlsx';
import { useAdmin } from '@/hooks/useAdmin';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { formatFirebaseError } from '@/lib/errorFormatter';
import {
  ArrowLeft,
  Settings as SettingsIcon,
  Building,
  Plus,
  Loader2,
  UserCog,
  GraduationCap,
  X,
  FileText,
  CalendarDays,
  ShieldCheck,
  Upload,
  Trash2,
} from 'lucide-react';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  collection, addDoc, updateDoc, deleteDoc, doc, onSnapshot,
  serverTimestamp, setDoc, getDoc, query, orderBy,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { LeavePolicy, Holiday, SystemSettings, LeaveSubType } from '@/types';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';

// ---------- Leave policy default seeds ----------
const DEFAULT_POLICIES: Omit<LeavePolicy, 'id'>[] = [
  { type: 'medical', label: 'Medical Leave', maxDaysPerYear: 10, description: 'Sick leave with medical certificate' },
  { type: 'casual', label: 'Casual Leave', maxDaysPerYear: 6, description: 'Personal reasons / casual absence' },
  { type: 'od', label: 'On Duty', maxDaysPerYear: 15, description: 'Industrial visits, workshops, events' },
];

// ---------- Simple PDF text extractor via FileReader ----------
const extractDatesFromText = (text: string): { date: string; name: string }[] => {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  const dateRegex = /(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}|\d{4}[\/\-]\d{1,2}[\/\-]\d{1,2})/;
  const results: { date: string; name: string }[] = [];

  lines.forEach(line => {
    const match = line.match(dateRegex);
    if (match) {
      const raw = match[1];
      // Normalize to YYYY-MM-DD
      const parts = raw.split(/[\/\-]/);
      let yyyy: string, mm: string, dd: string;
      if (parts[0].length === 4) { [yyyy, mm, dd] = parts; }
      else if (parts[2].length === 4) { [dd, mm, yyyy] = parts; }
      else { return; }
      const iso = `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
      let name = line.replace(match[0], '').replace(/[^a-zA-Z\s]/g, '').trim();

      // Filter out noise or irrelevent entries
      const nLower = name.toLowerCase();
      if (nLower.includes('sunday') || nLower.includes('saturday') || nLower.includes('weekend') || nLower.includes('maintenance')) {
        return;
      }
      if (!name) name = 'Holiday';

      if (name.length > 2) results.push({ date: iso, name });
    }
  });
  return results;
};

const Settings = () => {
  const {
    users, departments, classAssignments, loading,
    createDepartment, assignHOD, assignClassAdvisor, removeDepartment, removeClassAssignment
  } = useAdmin();

  // Dept/HOD/Advisor state
  const [newDepartment, setNewDepartment] = useState('');
  const [selectedDept, setSelectedDept] = useState('');
  const [selectedHOD, setSelectedHOD] = useState('');
  const [advisorDept, setAdvisorDept] = useState('');
  const [advisorYear, setAdvisorYear] = useState('');
  const [selectedAdvisor, setSelectedAdvisor] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [isAssigningHOD, setIsAssigningHOD] = useState(false);
  const [isAssigningAdvisor, setIsAssigningAdvisor] = useState(false);

  // Leave policy state
  const [policies, setPolicies] = useState<LeavePolicy[]>([]);
  const [savingPolicy, setSavingPolicy] = useState<string | null>(null);
  const [newPolicyType, setNewPolicyType] = useState('');
  const [newPolicyLabel, setNewPolicyLabel] = useState('');
  const [newPolicyDays, setNewPolicyDays] = useState(10);
  const [isAddingPolicy, setIsAddingPolicy] = useState(false);

  // Holiday state
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [newHolidayDate, setNewHolidayDate] = useState('');
  const [newHolidayName, setNewHolidayName] = useState('');
  const [newHolidayType, setNewHolidayType] = useState<Holiday['type']>('national');
  const [pdfLoading, setPdfLoading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const excelInputRef = useRef<HTMLInputElement>(null);

  // System settings
  const [minAttendance, setMinAttendance] = useState(75);
  const [semesterStart, setSemesterStart] = useState(format(new Date(), 'yyyy-MM-01'));
  const [semesterEnd, setSemesterEnd] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [savingSettings, setSavingSettings] = useState(false);

  // Active tab
  const [tab, setTab] = useState<'setup' | 'policy' | 'holidays' | 'system'>('setup');

  const navigate = useNavigate();
  const teachers = users.filter(u => u.role === 'teacher' || u.role === 'hod');
  const hods = users.filter(u => u.role === 'hod');

  // Load leave policies
  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'leavePolicies'), snap => {
      if (snap.empty) {
        // Seed defaults
        DEFAULT_POLICIES.forEach(p => addDoc(collection(db, 'leavePolicies'), p));
      } else {
        setPolicies(snap.docs.map(d => ({ id: d.id, ...d.data() }) as LeavePolicy));
      }
    });
    return unsub;
  }, []);

  // Load holidays
  useEffect(() => {
    const year = new Date().getFullYear();
    const q = query(collection(db, 'holidays'), orderBy('date', 'asc'));
    const unsub = onSnapshot(q, snap => {
      setHolidays(snap.docs.map(d => ({ id: d.id, ...d.data() }) as Holiday));
    });
    return unsub;
  }, []);

  // Load system settings
  useEffect(() => {
    const unsubSettings = onSnapshot(doc(db, 'systemSettings', 'global'), snap => {
      if (snap.exists()) {
        const data = snap.data();
        setMinAttendance(data.minAttendancePercent ?? 75);
        if (data.semesterStart) setSemesterStart(data.semesterStart);
        if (data.semesterEnd) setSemesterEnd(data.semesterEnd);
      }
    });
    return unsubSettings;
  }, []);

  // ---------- Handlers ----------
  const handleCreateDepartment = async () => {
    if (!newDepartment.trim()) return;
    setIsCreating(true);
    try {
      await createDepartment(newDepartment.trim());
      setNewDepartment('');
      toast.success('Department Created', { description: 'New department added successfully.' });
    } catch (e: any) { 
      const formattedError = formatFirebaseError(e);
      toast.error(formattedError.title, { description: formattedError.description }); 
    }
    finally { setIsCreating(false); }
  };

  const handleAssignHOD = async () => {
    if (!selectedDept || !selectedHOD) return;
    setIsAssigningHOD(true);
    try {
      await assignHOD(selectedDept, selectedHOD);
      setSelectedDept(''); setSelectedHOD('');
      toast.success('HOD Assigned');
    } catch (e: any) { 
      const formattedError = formatFirebaseError(e);
      toast.error(formattedError.title, { description: formattedError.description }); 
    }
    finally { setIsAssigningHOD(false); }
  };

  const handleAssignAdvisor = async () => {
    if (!advisorDept || !advisorYear || !selectedAdvisor) return;
    setIsAssigningAdvisor(true);
    try {
      await assignClassAdvisor(advisorDept, advisorYear, selectedAdvisor);
      setAdvisorDept(''); setAdvisorYear(''); setSelectedAdvisor('');
      toast.success('Advisor Assigned');
    } catch (e: any) { 
      const formattedError = formatFirebaseError(e);
      toast.error(formattedError.title, { description: formattedError.description }); 
    }
    finally { setIsAssigningAdvisor(false); }
  };

  const handleSavePolicy = async (policy: LeavePolicy) => {
    setSavingPolicy(policy.id);
    try {
      await updateDoc(doc(db, 'leavePolicies', policy.id), {
        maxDaysPerYear: policy.maxDaysPerYear, description: policy.description, label: policy.label
      });
      toast.success('Policy Saved');
    } catch (e: any) { 
      const formattedError = formatFirebaseError(e);
      toast.error(formattedError.title, { description: formattedError.description }); 
    }
    finally { setSavingPolicy(null); }
  };

  const handleAddPolicy = async () => {
    if (!newPolicyType.trim() || !newPolicyLabel.trim()) return;
    setIsAddingPolicy(true);
    try {
      await addDoc(collection(db, 'leavePolicies'), {
        type: newPolicyType.trim().toLowerCase().replace(/[^a-z0-9]/g, ''),
        label: newPolicyLabel.trim(),
        maxDaysPerYear: newPolicyDays,
        description: ''
      });
      setNewPolicyType('');
      setNewPolicyLabel('');
      setNewPolicyDays(10);
      toast.success('Policy Added');
    } catch (e: any) {
      const formattedError = formatFirebaseError(e);
      toast.error(formattedError.title, { description: formattedError.description });
    } finally {
      setIsAddingPolicy(false);
    }
  };

  const handleDeletePolicy = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'leavePolicies', id));
      toast.success('Policy Removed');
    } catch (e: any) {
      const formattedError = formatFirebaseError(e);
      toast.error(formattedError.title, { description: formattedError.description });
    }
  };

  const handleAddHoliday = async () => {
    if (!newHolidayDate || !newHolidayName.trim()) return;
    try {
      await addDoc(collection(db, 'holidays'), {
        date: newHolidayDate, name: newHolidayName.trim(), type: newHolidayType,
      });
      setNewHolidayDate(''); setNewHolidayName('');
      toast.success('Holiday Added');
    } catch (e: any) { 
      const formattedError = formatFirebaseError(e);
      toast.error(formattedError.title, { description: formattedError.description }); 
    }
  };

  const handleDeleteHoliday = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'holidays', id));
      toast.success('Holiday Removed');
    } catch (e: any) { 
      const formattedError = formatFirebaseError(e);
      toast.error(formattedError.title, { description: formattedError.description }); 
    }
  };

  const handleSaveSystemSettings = async () => {
    setSavingSettings(true);
    if (semesterEnd < semesterStart) {
      toast.error('Invalid Dates', { description: 'Semester end date must be after start date.' });
      setSavingSettings(false);
      return;
    }

    try {
      await setDoc(doc(db, 'systemSettings', 'global'), {
        minAttendancePercent: minAttendance,
        semesterStart,
        semesterEnd,
        updatedAt: serverTimestamp()
      }, { merge: true });
      toast.success('Settings Saved', { description: `Policy updated for the current semester.` });
    } catch (e: any) { 
      const formattedError = formatFirebaseError(e);
      toast.error(formattedError.title, { description: formattedError.description }); 
    }
    finally { setSavingSettings(false); }
  };

  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setPdfLoading(true);
    try {
      const data = await file.arrayBuffer();
      const workbook = XLSX.read(data);
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(sheet, { header: 1 }) as any[][];
      
      let added = 0;
      for (let i = 0; i < rows.length; i++) {
        // Skip header row if it contains keywords
        if (i === 0 && typeof rows[0][0] === 'string' && rows[0][0].toLowerCase().includes('date')) continue;

        const row = rows[i];
        let [rawDate, rawName] = row;
        if (!rawDate) continue;
        if (!rawName) rawName = 'Holiday';
        
        let parsedDate = '';
        if (typeof rawDate === 'number') {
           const dateInfo = XLSX.SSF.parse_date_code(rawDate);
           if (dateInfo) parsedDate = `${dateInfo.y}-${String(dateInfo.m).padStart(2,'0')}-${String(dateInfo.d).padStart(2,'0')}`;
        } else {
           const d = new Date(rawDate);
           if (!isNaN(d.getTime())) parsedDate = d.toISOString().split('T')[0];
           else {
             const parts = String(rawDate).split(/[\/\-]/);
             if (parts.length === 3) {
               if (parts[2].length === 4) parsedDate = `${parts[2]}-${parts[1].padStart(2,'0')}-${parts[0].padStart(2,'0')}`;
               else if (parts[0].length === 4) parsedDate = `${parts[0]}-${parts[1].padStart(2,'0')}-${parts[2].padStart(2,'0')}`;
             }
           }
        }

        if (parsedDate) {
          const nLower = String(rawName).toLowerCase();
          if (nLower.includes('sunday') || nLower.includes('saturday') || nLower.includes('weekend') || nLower.includes('maintenance')) continue;
          await addDoc(collection(db, 'holidays'), { date: parsedDate, name: String(rawName).trim(), type: 'college' });
          added++;
        }
      }
      
      toast.success(`${added} Holidays Imported`, { description: 'Calendar updated from spreadsheet.' });
      if (excelInputRef.current) excelInputRef.current.value = '';
    } catch (e: any) {
      console.error(e);
      toast.error('Upload Error', { description: 'Failed to read spreadsheet.' });
    } finally {
      setPdfLoading(false);
    }
  };

  const handlePDFUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 1024 * 1024) {
      toast.error('File too large', { description: 'The free OCR API only supports PDFs up to 1MB (1024KB). Please upload a smaller file.' });
      return;
    }

    setPdfLoading(true);
    try {
      toast.info('Processing PDF...', { description: 'Extracting text via OCR. This may take a moment.' });

      const formData = new FormData();
      formData.append('file', file);
      formData.append('apikey', 'K81829026788957'); // Free OCR.space API key
      formData.append('language', 'eng');

      const res = await fetch('https://api.ocr.space/parse/image', {
        method: 'POST',
        body: formData,
      });

      const data = await res.json();
      if (data.IsErroredOnProcessing) {
        throw new Error(data.ErrorMessage?.[0] || 'OCR API failed');
      }

      const text = data.ParsedResults?.[0]?.ParsedText || '';

      const found = extractDatesFromText(text);
      if (found.length === 0) {
        toast.error('No dates found', { description: 'Could not extract dates from this PDF. Try a text-based PDF or add holidays manually.' });
        return;
      }

      let added = 0;
      for (const h of found) {
        await addDoc(collection(db, 'holidays'), { date: h.date, name: h.name, type: 'college' });
        added++;
      }
      toast.success(`${added} Holidays Imported`, { description: 'Calendar updated with holidays from PDF.' });
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (e: any) {
      console.error('OCR Error:', e);
      toast.error('PDF Error', { description: e.message || 'Failed to process PDF.' });
    } finally {
      setPdfLoading(false);
    }
  };

  if (loading) return (
    <div className="flex items-center justify-center py-12">
      <Loader2 className="h-8 w-8 animate-spin text-primary" />
    </div>
  );

  const TABS = [
    { id: 'setup', label: 'Setup', icon: Building },
    { id: 'policy', label: 'Policy', icon: FileText },
    { id: 'holidays', label: 'Holidays', icon: CalendarDays },
    { id: 'system', label: 'System', icon: ShieldCheck },
  ] as const;

  return (
    <div className="max-w-lg mx-auto pb-8">
      <button onClick={() => navigate(-1)} className="flex items-center gap-2 text-muted-foreground hover:text-foreground mb-4 transition-colors">
        <ArrowLeft className="h-4 w-4" />Back
      </button>

      <div className="flex items-center gap-3 mb-6">
        <div className="inline-flex items-center justify-center w-10 h-10 rounded-xl gradient-primary">
          <SettingsIcon className="h-5 w-5 text-primary-foreground" />
        </div>
        <div>
          <h1 className="text-xl font-bold">Admin Settings</h1>
          <p className="text-sm text-muted-foreground">Configure departments, policies & holidays</p>
        </div>
      </div>

      {/* Tab Bar */}
      <div className="grid grid-cols-4 gap-1 p-1 bg-muted rounded-xl mb-6">
        {TABS.map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              'flex flex-col items-center gap-0.5 py-2 rounded-lg text-[10px] font-medium transition-all',
              tab === t.id ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground'
            )}
          >
            <t.icon className="h-3.5 w-3.5" />
            {t.label}
          </button>
        ))}
      </div>

      {/* -------- SETUP TAB -------- */}
      {tab === 'setup' && (
        <div className="space-y-6">
          {/* Create Department */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Building className="h-4 w-4 text-primary" />Create Department
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex gap-2">
                <Input placeholder="Department name" value={newDepartment} onChange={(e) => setNewDepartment(e.target.value)} />
                <Button onClick={handleCreateDepartment} disabled={isCreating || !newDepartment.trim()}>
                  {isCreating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                </Button>
              </div>
              {departments.length > 0 && (
                <div className="mt-4">
                  <p className="text-xs text-muted-foreground mb-2">Existing Departments:</p>
                  <div className="flex flex-wrap gap-2">
                    {departments.map((dept) => (
                      <div key={dept.id} className="flex flex-col gap-1 px-3 py-2 bg-secondary rounded text-xs">
                        <div className="flex items-center justify-between font-medium">
                          <span>{dept.name}</span>
                          <button onClick={async () => {
                            try {
                              await removeDepartment(dept.id);
                              toast.success('Department deleted', { description: `${dept.name} has been removed.` });
                            } catch { toast.error('Error', { description: 'Failed to delete department' }); }
                          }} className="ml-2 text-muted-foreground hover:text-destructive transition-colors shrink-0" title="Delete Department">
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                        {dept.hodId && (
                          <div className="text-[10px] text-muted-foreground border-t border-border/50 pt-1 mt-0.5">
                            HOD: {users.find(u => u.uid === dept.hodId)?.name || 'Unknown'}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Assign HOD */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <UserCog className="h-4 w-4 text-accent" />Assign HOD
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-2">
                <Label>Department</Label>
                <Select value={selectedDept} onValueChange={setSelectedDept}>
                  <SelectTrigger><SelectValue placeholder="Select department" /></SelectTrigger>
                  <SelectContent>
                    {departments.map((dept) => (<SelectItem key={dept.id} value={dept.id}>{dept.name}</SelectItem>))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>HOD (Teacher)</Label>
                <Select value={selectedHOD} onValueChange={setSelectedHOD}>
                  <SelectTrigger><SelectValue placeholder="Select teacher" /></SelectTrigger>
                  <SelectContent>
                    {hods.map((hod) => (<SelectItem key={hod.uid} value={hod.uid}>{hod.name} ({hod.email})</SelectItem>))}
                  </SelectContent>
                </Select>
              </div>
              <Button onClick={handleAssignHOD} disabled={isAssigningHOD || !selectedDept || !selectedHOD} className="w-full">
                {isAssigningHOD ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}Assign HOD
              </Button>
            </CardContent>
          </Card>

          {/* Assign Class Advisor */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <GraduationCap className="h-4 w-4 text-warning" />Assign Class Advisor
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label>Department</Label>
                  <Select value={advisorDept} onValueChange={setAdvisorDept}>
                    <SelectTrigger><SelectValue placeholder="Select dept" /></SelectTrigger>
                    <SelectContent>
                      {departments.map((dept) => (<SelectItem key={dept.id} value={dept.name}>{dept.name}</SelectItem>))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Year</Label>
                  <Input placeholder="e.g., 2024" value={advisorYear} onChange={(e) => setAdvisorYear(e.target.value)} />
                </div>
              </div>
              <div className="space-y-2">
                <Label>Advisor (Teacher)</Label>
                <Select value={selectedAdvisor} onValueChange={setSelectedAdvisor}>
                  <SelectTrigger><SelectValue placeholder="Select teacher" /></SelectTrigger>
                  <SelectContent>
                    {teachers.map((teacher) => (<SelectItem key={teacher.uid} value={teacher.uid}>{teacher.name} ({teacher.email})</SelectItem>))}
                  </SelectContent>
                </Select>
              </div>
              <Button onClick={handleAssignAdvisor} disabled={isAssigningAdvisor || !advisorDept || !advisorYear || !selectedAdvisor} className="w-full">
                {isAssigningAdvisor ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}Assign Advisor
              </Button>

              {classAssignments.length > 0 && (
                <div className="mt-4 pt-4 border-t border-border">
                  <p className="text-xs text-muted-foreground mb-2">Current Assignments:</p>
                  <div className="space-y-2">
                    {classAssignments.map((assignment) => {
                      const advisor = users.find(u => u.uid === assignment.advisorId);
                      return (
                        <div key={assignment.id} className="flex items-center justify-between text-xs p-2 bg-secondary rounded">
                          <div>
                            <span className="font-medium">{assignment.department} - Year {assignment.year}</span>
                            <span className="text-muted-foreground ml-2">→ {advisor?.name || 'Unknown'}</span>
                          </div>
                          <button onClick={async () => {
                            try {
                              await removeClassAssignment(assignment.id);
                              toast.success('Assignment removed');
                            } catch { toast.error('Error', { description: 'Failed to remove assignment' }); }
                          }} className="text-muted-foreground hover:text-destructive transition-colors pl-2" title="Remove Assignment">
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* -------- POLICY TAB -------- */}
      {tab === 'policy' && (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">Define max days per year for each leave type.</p>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Plus className="h-4 w-4 text-primary" />Add Leave Category
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Category Name</Label>
                  <Input placeholder="e.g., Maternity Leave" value={newPolicyLabel} onChange={e => setNewPolicyLabel(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Internal ID / Type</Label>
                  <Input placeholder="e.g., maternity" value={newPolicyType} onChange={e => setNewPolicyType(e.target.value)} />
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Max Days / Year</Label>
                <Input type="number" min="0" value={newPolicyDays} onChange={e => setNewPolicyDays(Number(e.target.value))} />
              </div>
              <Button onClick={handleAddPolicy} className="w-full" disabled={isAddingPolicy || !newPolicyLabel.trim() || !newPolicyType.trim()}>
                {isAddingPolicy ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Plus className="h-4 w-4 mr-2" />}Add Category
              </Button>
            </CardContent>
          </Card>

          {policies.length === 0 ? (
            <Card><CardContent className="p-8 text-center text-muted-foreground">Loading policies...</CardContent></Card>
          ) : (
            policies.map(policy => (
              <Card key={policy.id} className="overflow-hidden">
                <CardContent className="p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 flex-grow mr-2">
                      <span className={cn(
                        'text-xs px-2 py-0.5 rounded-full font-semibold',
                        policy.type === 'medical' && 'bg-destructive/10 text-destructive',
                        policy.type === 'casual' && 'bg-warning/10 text-warning',
                        policy.type === 'od' && 'bg-accent/10 text-accent',
                        !['medical', 'casual', 'od'].includes(policy.type) && 'bg-primary/10 text-primary'
                      )}>
                        {policy.type.charAt(0).toUpperCase() + policy.type.slice(1)}
                      </span>
                      <Input
                        className="font-medium h-8 text-sm"
                        value={policy.label}
                        onChange={e => setPolicies(p => p.map(x => x.id === policy.id ? { ...x, label: e.target.value } : x))}
                      />
                    </div>
                    <button onClick={() => handleDeletePolicy(policy.id)} className="text-muted-foreground hover:text-destructive flex-shrink-0">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs">Max Days / Year</Label>
                      <Input
                        type="number"
                        min="0"
                        max="365"
                        value={policy.maxDaysPerYear}
                        onChange={e => setPolicies(p => p.map(x => x.id === policy.id ? { ...x, maxDaysPerYear: Number(e.target.value) } : x))}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Description (optional)</Label>
                      <Input
                        value={policy.description || ''}
                        placeholder="Short description..."
                        onChange={e => setPolicies(p => p.map(x => x.id === policy.id ? { ...x, description: e.target.value } : x))}
                      />
                    </div>
                  </div>
                  <Button
                    size="sm"
                    onClick={() => handleSavePolicy(policy)}
                    disabled={savingPolicy === policy.id}
                    className="w-full"
                  >
                    {savingPolicy === policy.id ? <Loader2 className="h-3 w-3 animate-spin mr-2" /> : null}
                    Save Changes
                  </Button>
                </CardContent>
              </Card>
            ))
          )}
        </div>
      )}

      {/* -------- HOLIDAYS TAB -------- */}
      {tab === 'holidays' && (
        <div className="space-y-4">
          {/* File Import */}
          <Card className="border-dashed border-2">
            <CardContent className="p-4 space-y-2">
              <div className="flex items-center gap-2 mb-1">
                <Upload className="h-4 w-4 text-primary" />
                <p className="text-sm font-medium">Bulk Import Holidays</p>
              </div>
              <p className="text-xs text-muted-foreground">Upload a holiday calendar as a PDF, TXT, Excel (.xlsx/.xls) or CSV. Dates will be auto-extracted.</p>
              
              <div className="flex gap-2 pt-2">
                <input
                  ref={fileInputRef} type="file" accept=".pdf,.txt" onChange={handlePDFUpload} className="hidden"
                />
                <Button variant="outline" className="w-1/2 gap-2 text-xs" onClick={() => fileInputRef.current?.click()} disabled={pdfLoading}>
                  {pdfLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} PDF / TXT
                </Button>

                <input
                  ref={excelInputRef} type="file" accept=".xlsx,.xls,.csv" onChange={handleExcelUpload} className="hidden"
                />
                <Button variant="outline" className="w-1/2 gap-2 text-xs" onClick={() => excelInputRef.current?.click()} disabled={pdfLoading}>
                  {pdfLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Excel / CSV
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Manual Add */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Plus className="h-4 w-4 text-primary" />Add Holiday Manually
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Date</Label>
                  <Input type="date" value={newHolidayDate} onChange={e => setNewHolidayDate(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Type</Label>
                  <Select value={newHolidayType} onValueChange={(v: Holiday['type']) => setNewHolidayType(v)}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="national">National</SelectItem>
                      <SelectItem value="regional">Regional</SelectItem>
                      <SelectItem value="college">College</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Holiday Name</Label>
                <Input placeholder="e.g., Republic Day" value={newHolidayName} onChange={e => setNewHolidayName(e.target.value)} />
              </div>
              <Button onClick={handleAddHoliday} className="w-full" disabled={!newHolidayDate || !newHolidayName.trim()}>
                <Plus className="h-4 w-4 mr-2" />Add Holiday
              </Button>
            </CardContent>
          </Card>

          {/* Holiday List */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center gap-2">
                <CalendarDays className="h-4 w-4 text-accent" />
                Holidays ({holidays.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-0 space-y-2">
              {holidays.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-4">No holidays added yet</p>
              ) : (
                holidays.map(h => (
                  <div key={h.id} className="flex items-center justify-between py-2 border-b border-border last:border-0">
                    <div className="flex items-center gap-2">
                      <span className={cn(
                        'text-[10px] px-1.5 py-0.5 rounded font-semibold',
                        h.type === 'national' && 'bg-primary/10 text-primary',
                        h.type === 'regional' && 'bg-accent/10 text-accent',
                        h.type === 'college' && 'bg-warning/10 text-warning',
                      )}>
                        {h.type.charAt(0).toUpperCase()}
                      </span>
                      <div>
                        <p className="text-xs font-medium">{h.name}</p>
                        <p className="text-[10px] text-muted-foreground">{h.date}</p>
                      </div>
                    </div>
                    <button onClick={() => handleDeleteHoliday(h.id)} className="text-muted-foreground hover:text-destructive transition-colors p-1">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* -------- SYSTEM TAB -------- */}
      {tab === 'system' && (
        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center gap-2">
                <CalendarDays className="h-4 w-4 text-primary" />Academic Semester
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-muted-foreground">Define the timeline for the current semester here.</p>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label>Start Date</Label>
                  <Input type="date" value={semesterStart} onChange={e => setSemesterStart(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label>End Date</Label>
                  <Input type="date" value={semesterEnd} onChange={e => setSemesterEnd(e.target.value)} />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-primary" />Attendance Threshold
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-muted-foreground">Students below this percentage will be flagged for restricted leave.</p>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>Minimum Attendance %</Label>
                  <span className="text-2xl font-bold text-primary">{minAttendance}%</span>
                </div>
                <input
                  type="range"
                  min={50}
                  max={100}
                  step={5}
                  value={minAttendance}
                  onChange={e => setMinAttendance(Number(e.target.value))}
                  className="w-full accent-primary shadow-sm"
                />
              </div>
              <Button onClick={handleSaveSystemSettings} disabled={savingSettings} className="w-full gradient-primary">
                {savingSettings ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <ShieldCheck className="h-4 w-4 mr-2" />}
                Save Semester Config
              </Button>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
};

export default Settings;
