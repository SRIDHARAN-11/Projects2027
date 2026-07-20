import { useState } from 'react';
import { useRequests } from '@/hooks/useRequests';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { toast } from 'sonner';
import {
  ArrowLeft,
  Clock,
  CheckCircle2,
  XCircle,
  Calendar,
  User,
  Loader2,
  Paperclip,
  Building,
  Info,
  FileText,
  CheckSquare,
  Square,
} from 'lucide-react';
import { PageSkeleton } from '@/components/PageSkeleton';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";

const PendingRequests = () => {
  const { requests, loading, processRequest } = useRequests();
  const [processingId, setProcessingId] = useState<string | null>(null);
  const navigate = useNavigate();
  const getErrorMessage = (error: unknown) =>
    error instanceof Error ? error.message : "Failed to process request.";

  const pendingRequests = requests.filter(r => r.status === 'pending');

  // Batch selection state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [batchProcessing, setBatchProcessing] = useState(false);

  const toggleSelect = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === pendingRequests.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(pendingRequests.map(r => r.id)));
    }
  };

  const handleBatchAction = async (action: 'approved' | 'rejected', comment?: string) => {
    setBatchProcessing(true);
    let count = 0;
    for (const req of pendingRequests.filter(r => selectedIds.has(r.id))) {
      try {
        await processRequest(req.id, action, req.studentId, req.studentName, comment);
        count++;
      } catch (e) {
        console.error('Batch action error:', e);
      }
    }
    toast.success(`${count} request(s) ${action}`, { description: `Successfully processed ${count} requests.` });
    setSelectedIds(new Set());
    setBatchProcessing(false);
  };

  // Sanitize text
  const sanitize = (text: string) => text.replace(/<[^>]*>/g, '').trim();

  const [rejectionReason, setRejectionReason] = useState('');
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<{ id: string, studentId: string, studentName?: string } | null>(null);

  const handleAction = async (
    requestId: string,
    action: 'approved' | 'rejected',
    studentId: string,
    studentName?: string,
    comment?: string
  ) => {
    if (action === 'rejected' && !comment && !isDialogOpen) {
      setPendingAction({ id: requestId, studentId, studentName });
      setIsDialogOpen(true);
      return;
    }

    setProcessingId(requestId);
    try {
      await processRequest(requestId, action, studentId, studentName, comment);
      toast.success(`Request ${action}`, {
        description: `The leave request has been ${action}.`,
      });
      if (isDialogOpen) {
        setIsDialogOpen(false);
        setRejectionReason('');
        setPendingAction(null);
      }
    } catch (error: unknown) {
      toast.error("Error", {
        description: getErrorMessage(error),
      });
    } finally {
      setProcessingId(null);
    }
  };

  if (loading) {
    return <PageSkeleton />;
  }

  return (
    <div className="max-w-lg mx-auto">
      <button
        onClick={() => navigate(-1)}
        className="flex items-center gap-2 text-muted-foreground hover:text-foreground mb-4 transition-colors"
      >
        <ArrowLeft className="h-4 w-4" />
        Back
      </button>

      <div className="flex items-center gap-3 mb-6">
        <div className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-warning/10">
          <Clock className="h-5 w-5 text-warning" />
        </div>
        <div className="flex-1">
          <h1 className="text-xl font-bold">Pending Requests</h1>
          <p className="text-sm text-muted-foreground">{pendingRequests.length} awaiting review</p>
        </div>
      </div>

      {/* Batch Actions Bar */}
      {pendingRequests.length > 1 && (
        <div className="flex items-center gap-2 mb-4 p-3 bg-muted/50 rounded-xl border border-border">
          <button
            onClick={toggleSelectAll}
            className="flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            {selectedIds.size === pendingRequests.length
              ? <CheckSquare className="h-4 w-4 text-primary" />
              : <Square className="h-4 w-4" />}
            {selectedIds.size > 0 ? `${selectedIds.size} selected` : 'Select All'}
          </button>
          {selectedIds.size > 0 && (
            <div className="flex gap-2 ml-auto">
              <Button
                variant="success"
                size="sm"
                disabled={batchProcessing}
                onClick={() => handleBatchAction('approved')}
              >
                {batchProcessing ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <CheckCircle2 className="h-3 w-3 mr-1" />}
                Approve ({selectedIds.size})
              </Button>
              <Button
                variant="destructive"
                size="sm"
                disabled={batchProcessing}
                onClick={() => {
                  setPendingAction(null);
                  setIsDialogOpen(true);
                }}
              >
                <XCircle className="h-3 w-3 mr-1" />
                Reject ({selectedIds.size})
              </Button>
            </div>
          )}
        </div>
      )}

      {pendingRequests.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center">
            <CheckCircle2 className="h-12 w-12 mx-auto text-success/50 mb-3" />
            <p className="text-muted-foreground">No pending requests</p>
            <p className="text-sm text-muted-foreground mt-1">All caught up!</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {pendingRequests.map((request, index) => (
            <Card
              key={request.id}
              className="animate-slide-up overflow-hidden"
              style={{ animationDelay: `${index * 50}ms` }}
            >
              <CardContent className="p-0">
                <div className="p-4">
              <div className="flex items-start justify-between mb-3">
                    <div className="flex items-start gap-2">
                      {pendingRequests.length > 1 && (
                        <button
                          onClick={(e) => { e.stopPropagation(); toggleSelect(request.id); }}
                          className="mt-0.5 shrink-0"
                        >
                          {selectedIds.has(request.id)
                            ? <CheckSquare className="h-4 w-4 text-primary" />
                            : <Square className="h-4 w-4 text-muted-foreground hover:text-foreground" />}
                        </button>
                      )}
                      <div>
                      <div className="flex items-center gap-2 mb-1">
                        <User className="h-4 w-4 text-primary" />
                        <span className="font-semibold">{request.studentName || 'Unknown Student'}</span>
                        <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${request.type === 'od' ? 'bg-accent/10 text-accent' : 'bg-primary/10 text-primary'}`}>
                          {request.type === 'od' ? 'On Duty' : 'Leave'}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1">
                          <Building className="h-3 w-3" />
                          {request.department}
                        </span>
                        {request.year && (
                          <span>Year: {request.year}</span>
                        )}
                      </div>
                    </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 mb-3 p-2 bg-muted/50 rounded-lg">
                    <Calendar className="h-4 w-4 text-muted-foreground" />
                    <span className="text-sm font-medium">
                      {format(request.fromDate, 'MMM d')} - {format(request.toDate, 'MMM d, yyyy')}
                    </span>
                  </div>

                  <div className="mb-3">
                    <p className="text-xs font-semibold text-muted-foreground uppercase mb-1">Reason for {request.type === 'od' ? 'OD' : 'Leave'}:</p>
                    <p className="text-sm text-muted-foreground">
                      {request.reason}
                    </p>
                  </div>

                  {request.attachmentUrl && (
                    <div className="mb-4">
                      <p className="text-[10px] font-bold text-muted-foreground uppercase flex items-center gap-1 mb-2">
                        <Paperclip className="h-3 w-3" />
                        Verification document:
                      </p>
                      
                      {request.attachmentUrl.startsWith('data:application/pdf') ? (
                        <Button 
                          variant="outline" 
                          size="sm" 
                          className="w-full h-12 flex items-center justify-center gap-2 border-dashed bg-muted/30"
                          onClick={() => {
                            const pdfWindow = window.open("");
                            pdfWindow?.document.write(`
                              <html>
                                <body style="margin:0; padding:0; overflow:hidden;">
                                  <iframe width='100%' height='100%' style="border:none;" src='${request.attachmentUrl}'></iframe>
                                </body>
                              </html>
                            `);
                          }}
                        >
                          <FileText className="h-4 w-4 text-primary" />
                          <span className="text-xs">View PDF Evidence</span>
                        </Button>
                      ) : (
                        <div className="rounded-xl border border-border bg-muted/60 max-h-56 overflow-hidden flex items-center justify-center relative group p-2">
                          <img 
                            src={request.attachmentUrl} 
                            alt="Verification" 
                            className="max-h-52 object-contain w-full rounded-lg cursor-zoom-in hover:scale-105 transition-transform duration-300"
                            onClick={() => {
                              const w = window.open('about:blank');
                              w?.document.write(`
                                <html>
                                  <body style="margin:0; background:#f4f4f4; display:flex; justify-content:center; align-items:center; min-height:100vh;">
                                    <img src="${request.attachmentUrl}" style="max-width:98%; border-radius:8px; box-shadow:0 4px 12px rgba(0,0,0,0.1);" />
                                  </body>
                                </html>
                              `);
                            }}
                          />
                          <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors pointer-events-none rounded-lg" />
                        </div>
                      )}
                      <p className="text-[10px] text-muted-foreground mt-2 text-center italic">Click to view full document</p>
                    </div>
                  )}

                  <div className="flex gap-2">
                    <Button
                      variant="success"
                      className="flex-1"
                      onClick={() => handleAction(request.id, 'approved', request.studentId, request.studentName)}
                      disabled={processingId === request.id}
                    >
                      {processingId === request.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <>
                          <CheckCircle2 className="h-4 w-4 mr-1" />
                          Approve
                        </>
                      )}
                    </Button>
                    <Button
                      variant="destructive"
                      className="flex-1"
                      onClick={() => handleAction(request.id, 'rejected', request.studentId, request.studentName)}
                      disabled={processingId === request.id}
                    >
                      {processingId === request.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <>
                          <XCircle className="h-4 w-4 mr-1" />
                          Reject
                        </>
                      )}
                    </Button>
                  </div>
                </div>

                <div className="px-4 py-2 bg-muted/50 border-t border-border">
                  <p className="text-xs text-muted-foreground">
                    Submitted on {format(request.createdAt, 'MMM d, yyyy • h:mm a')}
                  </p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reason for Rejection</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <p className="text-sm text-muted-foreground">
              Please provide a reason for rejecting the request from {pendingAction?.studentName}.
            </p>
            <Textarea
              placeholder="Enter reason here..."
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              className="h-32"
            />
          </div>
          <DialogFooter className="flex gap-2 sm:justify-end">
            <Button
              variant="outline"
              onClick={() => {
                setIsDialogOpen(false);
                setRejectionReason('');
                setPendingAction(null);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                const cleanComment = sanitize(rejectionReason);
                if (pendingAction) {
                  handleAction(pendingAction.id, 'rejected', pendingAction.studentId, pendingAction.studentName, cleanComment);
                } else if (selectedIds.size > 0) {
                  // Batch reject
                  handleBatchAction('rejected', cleanComment);
                  setIsDialogOpen(false);
                  setRejectionReason('');
                }
              }}
              disabled={!rejectionReason.trim() || processingId !== null || batchProcessing}
            >
              {(processingId || batchProcessing) ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <XCircle className="h-4 w-4 mr-2" />}
              {selectedIds.size > 0 && !pendingAction ? `Reject ${selectedIds.size} Request(s)` : 'Reject Request'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default PendingRequests;
