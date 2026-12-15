"use client";

import { Copy, ShieldCheck } from "lucide-react";
import { useState, useTransition } from "react";
import { Avatar } from "@/components/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Input, Notice, Textarea } from "@/components/ui/field";
import { formatDate } from "@/lib/dates";
import type { MemberProfile, Report, Squad, SquadMember } from "@/lib/squad-data";
import { leaveSquad, removeMember, report, resolveReport, rotateInvite, setBlocked, setMemberRole, updateSquad } from "./actions";

type SharedDream = { id: string; user_id: string; title: string; progress: number; status: string };
type Props = { dreams: SharedDream[]; squad: Squad; members: SquadMember[]; profiles: Record<string, MemberProfile>; me: string; isAdmin: boolean; blocked: string[]; reports: Report[]; origin: string };

const label = (p: MemberProfile | null | undefined) => (p ? p.display_name || p.username : "Former member");

export function Members({ dreams, squad, members, profiles, me, isAdmin, blocked, reports, origin }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [name, setName] = useState(squad.name);
  const [description, setDescription] = useState(squad.description);
  const [saved, setSaved] = useState(false);
  const [reporting, setReporting] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [reported, setReported] = useState(false);
  const [pending, start] = useTransition();
  const link = `${origin}/squad/join/${squad.invite_code}`;
  const admins = members.filter((m) => m.role === "admin").length;

  const run = (action: () => Promise<{ ok: true } | { ok: false; error: string }>, after?: () => void) =>
    start(async () => {
      setError(null);
      const result = await action();
      setConfirm(null);
      if (!result.ok) return setError(result.error);
      after?.();
    });

  return (
    <div className="max-w-2xl space-y-4">
      {error ? <Notice>{error}</Notice> : null}

      <Card>
        <CardHeader eyebrow="Invite" title="Bring a friend in" />
        <p className="-mt-2 text-sm text-ink-muted">
          Anyone with this link can join until the squad is full ({members.length}/15). Share it only with people you trust.
        </p>
        <div className="mt-4 flex gap-2">
          <label htmlFor="invite-link" className="sr-only">
            Invite link
          </label>
          <Input id="invite-link" readOnly value={link} className="min-w-0 flex-1 font-mono text-[13px]" onFocus={(e) => e.currentTarget.select()} />
          <Button
            variant="secondary"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(link);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              } catch {
                setError("Copying isn’t available here — select the link and copy it.");
              }
            }}
          >
            <Copy size={15} aria-hidden /> {copied ? "Copied" : "Copy"}
          </Button>
        </div>
        {isAdmin ? (
          <Button variant="ghost" size="sm" className="mt-3" disabled={pending} onClick={() => run(rotateInvite)}>
            Replace link (the old one stops working)
          </Button>
        ) : null}
      </Card>

      <Card>
        <CardHeader eyebrow="Members" title={`${members.length} of 15`} />
        <ul className="divide-y divide-line">
          {members.map((m) => {
            const isMe = m.user_id === me;
            const isBlocked = blocked.includes(m.user_id);
            return (
              <li key={m.user_id} className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
                <Avatar url={m.profile?.avatar_url ?? null} name={label(m.profile)} size={38} frame={m.profile?.frame} />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 truncate text-sm font-medium text-ink">
                    {label(m.profile)}
                    {isMe ? <span className="font-normal text-ink-faint">(you)</span> : null}
                    {m.role === "admin" ? <ShieldCheck size={14} className="shrink-0 text-primary" aria-label="Admin" /> : null}
                  </p>
                  <p className="text-xs text-ink-faint">
                    Level {m.profile?.level ?? 1} · joined {formatDate(m.joined_at.slice(0, 10))}
                  </p>
                  {!isMe && !isBlocked
                    ? dreams
                        .filter((d) => d.user_id === m.user_id)
                        .map((d) => (
                          <p key={d.id} className="mt-0.5 truncate text-xs text-ink-muted">
                            Dream: {d.title} · <span className="tabular-nums">{d.status === "achieved" ? "achieved" : `${d.progress}%`}</span>
                          </p>
                        ))
                    : null}
                </div>
                {confirm === m.user_id ? (
                  <span className="flex gap-2">
                    <Button variant="danger" size="sm" disabled={pending} onClick={() => run(() => removeMember(m.user_id))}>
                      Remove {label(m.profile)}
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setConfirm(null)}>
                      Cancel
                    </Button>
                  </span>
                ) : !isMe ? (
                  <span className="flex flex-wrap gap-1">
                    <Button variant="ghost" size="sm" disabled={pending} onClick={() => run(() => setBlocked(m.user_id, !isBlocked))}>
                      {isBlocked ? "Unblock" : "Block"}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-expanded={reporting === m.user_id}
                      onClick={() => {
                        setReason("");
                        setReported(false);
                        setReporting((v) => (v === m.user_id ? null : m.user_id));
                      }}
                    >
                      Report
                    </Button>
                    {isAdmin ? (
                      <>
                        <Button variant="ghost" size="sm" disabled={pending} onClick={() => run(() => setMemberRole(m.user_id, m.role === "admin" ? "member" : "admin"))}>
                          {m.role === "admin" ? "Remove admin" : "Make admin"}
                        </Button>
                        <Button variant="ghost" size="sm" disabled={pending} onClick={() => setConfirm(m.user_id)}>
                          Remove
                        </Button>
                      </>
                    ) : null}
                  </span>
                ) : null}
                {reporting === m.user_id ? (
                  <form
                    className="flex basis-full flex-wrap gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      run(
                        () => report({ target_type: "member", target_id: m.user_id, reason }),
                        () => {
                          setReporting(null);
                          setReason("");
                          setReported(true);
                        },
                      );
                    }}
                  >
                    <label htmlFor={`report-member-${m.user_id}`} className="sr-only">
                      Why are you reporting {label(m.profile)}?
                    </label>
                    <Input id={`report-member-${m.user_id}`} className="h-9 min-w-0 flex-1" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={`Why are you reporting ${label(m.profile)}?`} />
                    <Button type="submit" size="sm" variant="secondary" disabled={pending}>
                      Send report
                    </Button>
                  </form>
                ) : null}
              </li>
            );
          })}
        </ul>
        {reported ? (
          <div className="mt-4">
            <Notice tone="success">Reported to your squad admins.</Notice>
          </div>
        ) : null}
        <p className="mt-4 text-xs text-ink-faint">Blocking hides someone’s posts, comments and messages from you. They aren’t told.</p>
      </Card>

      {isAdmin ? (
        <Card>
          <CardHeader eyebrow="Admin" title="Reports" />
          {reports.length ? (
            <ul className="divide-y divide-line">
              {reports.map((r) => (
                <li key={r.id} className="flex flex-wrap items-start gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-ink-faint">
                      {r.target_type === "member" ? `Member ${r.target_user_id ? label(profiles[r.target_user_id]) : ""}` : `A ${r.target_type}${r.target_user_id ? ` by ${label(profiles[r.target_user_id])}` : ""}`} · reported by {label(profiles[r.reporter_id])} · {formatDate(r.created_at.slice(0, 10))}
                    </p>
                    {r.excerpt && r.target_type !== "member" ? <p className="mt-1.5 whitespace-pre-wrap break-words border-l-2 border-line pl-3 text-sm text-ink-muted">{r.excerpt}</p> : null}
                    <p className="mt-1.5 break-words text-sm text-ink">
                      <span className="text-ink-faint">Reason · </span>
                      {r.reason}
                    </p>
                  </div>
                  <span className="flex flex-wrap gap-1">
                    {r.target_type !== "member" ? (
                      <Button variant="danger" size="sm" disabled={pending} onClick={() => run(() => resolveReport(r.id, true))}>
                        Remove it
                      </Button>
                    ) : null}
                    <Button variant="secondary" size="sm" disabled={pending} onClick={() => run(() => resolveReport(r.id, false))}>
                      Dismiss
                    </Button>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-muted">No open reports. Members can report posts, comments, chat messages, templates and each other; reports land here.</p>
          )}
        </Card>
      ) : null}

      {isAdmin ? (
        <Card>
          <CardHeader eyebrow="Admin" title="Squad details" />
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              setSaved(false);
              run(
                () => updateSquad({ name, description }),
                () => setSaved(true),
              );
            }}
          >
            <Field label="Squad name" htmlFor="edit-squad-name">
              <Input id="edit-squad-name" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field label="Description" htmlFor="edit-squad-description">
              <Textarea id="edit-squad-description" rows={2} maxLength={300} className="min-h-16!" value={description} onChange={(e) => setDescription(e.target.value)} />
            </Field>
            {saved ? <Notice tone="success">Saved.</Notice> : null}
            <Button type="submit" variant="secondary" disabled={pending}>
              Save
            </Button>
          </form>
        </Card>
      ) : null}

      <Card>
        <CardHeader eyebrow="Membership" title="Leave this squad" />
        <p className="-mt-2 text-sm text-ink-muted">
          Your challenges, XP and level stay with you. {isAdmin && admins === 1 && members.length > 1 ? "The longest-standing member becomes admin." : ""}
          {members.length === 1 ? "You are the last member, so the squad and its feed will be deleted." : ""}
        </p>
        {confirm === "leave" ? (
          <div className="mt-4 flex gap-2">
            <Button variant="danger" disabled={pending} onClick={() => run(leaveSquad)}>
              {pending ? "Leaving…" : "Yes, leave squad"}
            </Button>
            <Button variant="ghost" onClick={() => setConfirm(null)}>
              Cancel
            </Button>
          </div>
        ) : (
          <Button variant="ghost" className="mt-3" onClick={() => setConfirm("leave")}>
            Leave squad
          </Button>
        )}
      </Card>
    </div>
  );
}
