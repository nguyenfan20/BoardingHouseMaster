"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { EmptyState } from "@/components/ui/empty-state";
import { NoInvitesIllustration } from "@/components/illustrations";
import { getInviteStatus } from "@/lib/invites";
import type { Database } from "@/types/database";
import { createRoomInvite, revokeRoomInvite } from "./actions";

type RoomInvite = Database["public"]["Tables"]["room_invites"]["Row"];

export function InviteManager({
  roomId,
  initialInvites,
  canInvite = true,
}: {
  roomId: string;
  initialInvites: RoomInvite[];
  /** false khi phòng chưa "Nhận phòng" — người đăng ký phải thuộc một lượt thuê. */
  canInvite?: boolean;
}) {
  const [invites, setInvites] = useState(initialInvites);
  const [newLink, setNewLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [isRevoking, startRevoke] = useTransition();
  const { toast } = useToast();

  function handleCreate() {
    setNewLink(null);
    startTransition(async () => {
      let url: string;
      try {
        ({ url } = await createRoomInvite(roomId));
      } catch {
        toast({ message: "Không tạo được link — phòng phải đang có lượt thuê (Nhận phòng trước).", tone: "error" });
        return;
      }
      setNewLink(url);
      setCopied(false);
      setInvites((prev) => [
        {
          id: crypto.randomUUID(),
          room_id: roomId,
          token: "",
          created_by: null,
          expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
          used_at: null,
          used_by: null,
          revoked_at: null,
          created_at: new Date().toISOString(),
        },
        ...prev,
      ]);
    });
  }

  function handleRevoke(inviteId: string) {
    startRevoke(async () => {
      try {
        await revokeRoomInvite(inviteId, roomId);
        setInvites((prev) =>
          prev.map((inv) => (inv.id === inviteId ? { ...inv, revoked_at: new Date().toISOString() } : inv))
        );
        toast({ message: "Đã thu hồi link. Tenant không dùng link này để đăng ký được nữa." });
      } catch {
        toast({ message: "Không thu hồi được link. Vui lòng thử lại.", tone: "error" });
      } finally {
        setRevokingId(null);
      }
    });
  }

  async function handleCopy() {
    if (!newLink) return;
    await navigator.clipboard.writeText(newLink);
    setCopied(true);
    toast({ message: "Đã copy link đăng ký." });
  }

  return (
    <div className="space-y-4">
      <Button type="button" onClick={handleCreate} isLoading={isPending} disabled={!canInvite}>
        Tạo link đăng ký
      </Button>
      {!canInvite && (
        <p className="text-sm text-neutral-600">Phòng đang trống — bấm “Nhận phòng” trước, rồi tạo link cho người thuê đăng ký.</p>
      )}

      {newLink && (
        <div className="flex flex-col gap-2 rounded-xl bg-brand-50 p-3 sm:flex-row sm:items-center sm:justify-between">
          <code className="break-all text-sm text-brand-900">{newLink}</code>
          <Button type="button" variant="secondary" onClick={handleCopy} className="shrink-0">
            {copied ? "Đã copy" : "Copy link"}
          </Button>
        </div>
      )}

      {invites.length === 0 ? (
        <EmptyState
          illustration={<NoInvitesIllustration />}
          title="Chưa có link nào"
          description="Tạo link đầu tiên để tenant tự đăng ký tài khoản cho phòng này."
        />
      ) : (
        <ul className="space-y-2">
          {invites.map((invite) => {
            const status = getInviteStatus(invite);
            return (
              <li
                key={invite.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-neutral-200 px-4 py-3 text-sm"
              >
                <div>
                  <StatusBadge status={status} />
                  <span className="ml-3 text-neutral-600">
                    Tạo lúc {new Date(invite.created_at).toLocaleString("vi-VN")}
                  </span>
                </div>
                {status === "active" && (
                  <Button type="button" variant="ghost" onClick={() => setRevokingId(invite.id)} disabled={isRevoking}>
                    Thu hồi
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmDialog
        open={revokingId !== null}
        title="Thu hồi link đăng ký?"
        description="Người đang giữ link này sẽ không đăng ký tài khoản được nữa. Muốn mời lại phải tạo link mới."
        confirmLabel="Thu hồi"
        tone="danger"
        isLoading={isRevoking}
        onConfirm={() => revokingId && handleRevoke(revokingId)}
        onCancel={() => setRevokingId(null)}
      />
    </div>
  );
}
