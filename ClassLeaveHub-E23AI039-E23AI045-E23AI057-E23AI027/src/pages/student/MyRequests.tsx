import { useRequests } from '@/hooks/useRequests';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import {
  ArrowLeft,
  Clock,
  CheckCircle2,
  XCircle,
  Calendar,
  FileText,
  Paperclip
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { PageSkeleton } from '@/components/PageSkeleton';

const MyRequests = () => {
  const { requests, loading } = useRequests();
  const navigate = useNavigate();

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'pending':
        return <Clock className="h-4 w-4" />;
      case 'approved':
        return <CheckCircle2 className="h-4 w-4" />;
      case 'rejected':
        return <XCircle className="h-4 w-4" />;
      default:
        return null;
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'pending':
        return 'bg-warning/10 text-warning border-warning/20';
      case 'approved':
        return 'bg-success/10 text-success border-success/20';
      case 'rejected':
        return 'bg-destructive/10 text-destructive border-destructive/20';
      default:
        return '';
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
        <div className="inline-flex items-center justify-center w-10 h-10 rounded-xl gradient-primary">
          <FileText className="h-5 w-5 text-primary-foreground" />
        </div>
        <div>
          <h1 className="text-xl font-bold">My Requests</h1>
          <p className="text-sm text-muted-foreground">{requests.length} total requests</p>
        </div>
      </div>

      {requests.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center">
            <FileText className="h-12 w-12 mx-auto text-muted-foreground/50 mb-3" />
            <p className="text-muted-foreground">No leave requests yet</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {requests.map((request, index) => (
            <Card
              key={request.id}
              className="animate-slide-up overflow-hidden"
              style={{ animationDelay: `${index * 50}ms` }}
            >
              <CardContent className="p-0">
                <div className="p-4">
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <Calendar className="h-4 w-4 text-muted-foreground" />
                      <span className="font-medium text-sm">
                        {format(request.fromDate, 'MMM d')} - {format(request.toDate, 'MMM d, yyyy')}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${request.type === 'od' ? 'bg-accent/10 text-accent' : 'bg-primary/10 text-primary'}`}>
                        {request.type === 'od' ? 'On Duty' : 'Leave'}
                      </span>
                      <Badge className={cn("capitalize gap-1", getStatusColor(request.status))}>
                        {getStatusIcon(request.status)}
                        {request.status}
                      </Badge>
                    </div>
                  </div>

                  <p className="text-sm text-muted-foreground line-clamp-2 mb-2">
                    {request.reason}
                  </p>

                  {request.attachmentUrl && (
                    <div className="mt-2 group relative">
                      <p className="text-[10px] font-semibold text-muted-foreground uppercase mb-1 flex items-center gap-1">
                        <Paperclip className="h-3 w-3" />
                        Supporting Document:
                      </p>
                      
                      {request.attachmentUrl.startsWith('data:application/pdf') ? (
                        <Button 
                          variant="outline" 
                          size="sm" 
                          className="w-full h-12 flex items-center justify-center gap-2 border-dashed"
                          onClick={() => {
                            const pdfWindow = window.open("");
                            pdfWindow?.document.write(`<iframe width='100%' height='100%' src='${request.attachmentUrl}'></iframe>`);
                          }}
                        >
                          <FileText className="h-4 w-4 text-primary" />
                          <span className="text-xs">View PDF Document</span>
                        </Button>
                      ) : (
                        <div className="rounded-lg border bg-muted/30 overflow-hidden max-h-48 flex items-center justify-center">
                          <img 
                            src={request.attachmentUrl} 
                            alt="Attachment" 
                            className="max-sm:max-h-32 max-h-48 object-contain w-full cursor-zoom-in hover:scale-105 transition-transform"
                            onClick={() => window.open(request.attachmentUrl, '_blank')}
                          />
                        </div>
                      )}
                      
                      <p className="text-[9px] text-muted-foreground mt-1 italic text-center">Click to view full screen</p>
                    </div>
                  )}
                </div>

                  {request.status !== 'pending' && (
                    <div className={cn(
                      "mt-3 p-3 rounded-lg text-xs space-y-2",
                      request.status === 'approved' ? "bg-success/5 border border-success/10" : "bg-destructive/5 border border-destructive/10"
                    )}>
                      <div className="flex items-center gap-2">
                        <div className={cn(
                          "w-1.5 h-1.5 rounded-full",
                          request.status === 'approved' ? "bg-success" : "bg-destructive"
                        )} />
                        <span className="font-semibold text-muted-foreground uppercase tracking-wider text-[10px]">
                          {request.status === 'approved' ? 'Approved' : 'Rejected'} By
                        </span>
                      </div>
                      <div className="flex items-center gap-2 px-3.5">
                        <span className="font-medium text-foreground italic">
                          {request.actedByRole === 'hod' ? 'HOD' : 'Class Advisor'}
                        </span>
                        <span className="text-muted-foreground">•</span>
                        <span className="font-medium text-foreground">{request.actedByName || 'Advisor'}</span>
                      </div>
                      {request.status === 'rejected' && request.comment && (
                        <div className="mt-2 px-3.5 pt-2 border-t border-border/50">
                          <span className="font-semibold text-muted-foreground uppercase tracking-wider text-[10px] block mb-1">
                            Reason for Rejection
                          </span>
                          <p className="text-foreground text-sm italic">
                            "{request.comment}"
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                <div className="px-4 py-2 bg-muted/50 border-t border-border mt-auto">
                  <p className="text-xs text-muted-foreground">
                    Submitted on {format(request.createdAt, 'MMM d, yyyy • h:mm a')}
                  </p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};

export default MyRequests;
