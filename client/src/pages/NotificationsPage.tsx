import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import { CheckCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import {
  EmptyState,
  ErrorBanner,
  PaginationBar,
  SkeletonRows,
} from "@/components/shared/States";
import { ApiClientError } from "@/lib/api";
import { formatDateTimeIST } from "@/lib/format";
import {
  fetchNotificationsApi,
  markAllNotificationsReadApi,
  markNotificationReadApi,
} from "@/lib/gymApi";
import type { NotificationItem, PaginationMeta } from "@/types/gym";

export function NotificationsPage() {
  const { pushToast } = useToast();

  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 1,
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchNotificationsApi({ unreadOnly, page, limit: 20 });
      setItems(res.items);
      setUnreadCount(res.unreadCount);
      setPagination(res.pagination);
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : "Failed to load notifications.");
    } finally {
      setLoading(false);
    }
  }, [unreadOnly, page]);

  useEffect(() => {
    setPage(1);
  }, [unreadOnly]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  async function handleMarkRead(id: string) {
    setBusy(true);
    try {
      await markNotificationReadApi(id);
      await loadNotifications();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : "Action failed.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleMarkAllRead() {
    setBusy(true);
    try {
      await markAllNotificationsReadApi();
      pushToast("All alerts marked as read.", "success");
      await loadNotifications();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : "Action failed.", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground">
            Reminders & Alerts • {unreadCount} Unread
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">
            Notifications
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant={unreadOnly ? "primary" : "secondary"}
            size="sm"
            onClick={() => setUnreadOnly((prev) => !prev)}
          >
            {unreadOnly ? "Showing Unread Only" : "Show Unread Only"}
          </Button>
          {unreadCount > 0 && (
            <Button variant="secondary" size="sm" disabled={busy} onClick={handleMarkAllRead}>
              <CheckCheck className="h-4 w-4" /> Mark All Read
            </Button>
          )}
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadNotifications} />}

      {loading ? (
        <SkeletonRows rows={5} />
      ) : items.length === 0 ? (
        <EmptyState
          title="No notifications"
          description={
            unreadOnly
              ? "You have read every alert."
              : "Membership expiry reminders, fee dues, and important alerts appear here automatically."
          }
        />
      ) : (
        <div className="space-y-4">
          <div className="space-y-2.5">
            {items.map((item) => (
              <Card
                key={item.id}
                className={item.isRead ? "opacity-75" : "border-primary/40"}
              >
                <CardContent className="flex flex-wrap items-center justify-between gap-4 pt-5 pb-5">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      {!item.isRead && (
                        <span className="h-2 w-2 rounded-full bg-primary" aria-hidden="true" />
                      )}
                      <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">
                        {item.type.replace(/_/g, " ")}
                      </span>
                      <span className="font-mono text-[11px] text-muted-foreground">
                        • {formatDateTimeIST(item.createdAt)}
                      </span>
                    </div>
                    <p className="font-medium text-foreground">{item.title}</p>
                    <p className="text-sm text-muted-foreground">{item.message}</p>
                  </div>

                  <div className="flex items-center gap-2">
                    {item.entityType === "Member" && item.entityId && (
                      <Link to={`/members/${item.entityId}`}>
                        <Button variant="secondary" size="sm">
                          View Member
                        </Button>
                      </Link>
                    )}
                    {!item.isRead && (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={busy}
                        onClick={() => handleMarkRead(item.id)}
                      >
                        Mark Read
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          <PaginationBar pagination={pagination} onPageChange={setPage} />
        </div>
      )}
    </div>
  );
}
