import { useRequests } from '@/hooks/useRequests';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import {
  ArrowLeft,
  CheckCircle2,
  XCircle,
  ClipboardList,
  User,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { PageSkeleton } from '@/components/PageSkeleton';

const Logs = () => {
  const { logs, loading } = useRequests();
  const navigate = useNavigate();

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
          <ClipboardList className="h-5 w-5 text-primary-foreground" />
        </div>
        <div>
          <h1 className="text-xl font-bold">Action Logs</h1>
          <p className="text-sm text-muted-foreground">{logs.length} processed requests</p>
        </div>
      </div>

      {logs.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center">
            <ClipboardList className="h-12 w-12 mx-auto text-muted-foreground/50 mb-3" />
            <p className="text-muted-foreground">No logs yet</p>
            <p className="text-sm text-muted-foreground mt-1">Process some requests to see them here</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {logs.map((log, index) => (
            <Card
              key={log.id}
              className="animate-slide-up"
              style={{ animationDelay: `${index * 50}ms` }}
            >
              <CardContent className="p-4">
                <div className="flex items-start justify-between">
                  <div className="flex items-start gap-3">
                    <div className={cn(
                      "inline-flex items-center justify-center w-8 h-8 rounded-full",
                      log.action === 'approved' ? "bg-success/10" : "bg-destructive/10"
                    )}>
                      {log.action === 'approved' ? (
                        <CheckCircle2 className="h-4 w-4 text-success" />
                      ) : (
                        <XCircle className="h-4 w-4 text-destructive" />
                      )}
                    </div>
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <User className="h-3 w-3 text-muted-foreground" />
                        <span className="font-medium text-sm">{log.studentName || 'Unknown Student'}</span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {log.action === 'approved' ? 'Approved' : 'Rejected'} by {log.actionByRole === 'hod' ? 'HOD' : 'Advisor'} ({log.actionByName || 'Unknown'})
                      </p>
                    </div>
                  </div>
                  <Badge
                    className={cn(
                      "capitalize",
                      log.action === 'approved'
                        ? "bg-success/10 text-success border-success/20"
                        : "bg-destructive/10 text-destructive border-destructive/20"
                    )}
                  >
                    {log.action}
                  </Badge>
                </div>
                {log.comment && (
                  <div className="mt-3 p-2 bg-muted/30 rounded-lg border border-border/50">
                    <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-1">
                      Note / Reason:
                    </p>
                    <p className="text-xs italic text-foreground">"{log.comment}"</p>
                  </div>
                )}
                <p className="text-xs text-muted-foreground mt-3 pt-3 border-t border-border">
                  {format(log.timestamp, 'MMM d, yyyy • h:mm a')}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};

export default Logs;
