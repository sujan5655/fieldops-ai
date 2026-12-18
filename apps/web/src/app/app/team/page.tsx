"use client";
import { Mail, RotateCw, UserPlus, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Avatar, Badge, Button, Field, Input, PageHeader, Panel, PanelHeader, Select, Skeleton, Table, Td, Th } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { useInvitationsQuery, useInviteMutation, useMembersQuery, useResendInviteMutation, useRevokeInviteMutation, useUpdateMemberRoleMutation } from "@/lib/endpoints";
import { d, fullName, ROLE_LABEL } from "@/lib/format";
import { useSession } from "@/lib/session";
import type { Role } from "@/lib/types";

const ROLE_HELP: Record<Exclude<Role, "OWNER">, string> = {
  ADMIN: "Everything except ownership",
  DISPATCHER: "Requests, jobs, schedule, customers",
  TECHNICIAN: "Own jobs on mobile, time, photos, parts",
  ACCOUNTANT: "Quotes, invoices, payments, reports",
};

export default function Team() {
  const { orgId, role, user } = useSession();
  const { data: members, isLoading } = useMembersQuery(orgId!, { skip: !orgId });
  const { data: invites } = useInvitationsQuery(orgId!, { skip: !orgId });
  const [invite, { isLoading: inviting }] = useInviteMutation();
  const [revoke] = useRevokeInviteMutation();
  const [resend] = useResendInviteMutation();
  const [updateRole] = useUpdateMemberRoleMutation();
  const [email, setEmail] = useState("");
  const [newRole, setNewRole] = useState<Role>("TECHNICIAN");
  const [devLink, setDevLink] = useState<string | null>(null);
  const roles: Role[] = role === "OWNER" ? ["ADMIN", "DISPATCHER", "TECHNICIAN", "ACCOUNTANT"] : ["DISPATCHER", "TECHNICIAN", "ACCOUNTANT"];

  return (
    <div className="space-y-6">
      <PageHeader title="Team" description="Who can access this company, and what they can do." />
      <Panel>
        <PanelHeader title="Invite someone" />
        <form className="grid gap-4 p-5 md:grid-cols-[1fr_220px_auto] md:items-end" onSubmit={async (e) => {
          e.preventDefault();
          try {
            const r = await invite({ orgId: orgId!, email, role: newRole }).unwrap();
            toast.success(`Invitation sent to ${email}`);
            setDevLink(r.devInviteUrl ?? null);
            setEmail("");
          } catch (er) { toast.error(errorMessage(er)); }
        }}>
          <Field label="Email" htmlFor="ie"><Input id="ie" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="name@company.com" /></Field>
          <Field label="Role" htmlFor="ir" hint={ROLE_HELP[newRole as Exclude<Role, "OWNER">]}>
            <Select id="ir" value={newRole} onChange={(e) => setNewRole(e.target.value as Role)}>{roles.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</Select>
          </Field>
          <Button loading={inviting} icon={<UserPlus className="size-4" />} className="md:mb-[22px]">Send invite</Button>
        </form>
        {devLink ? <p className="mx-5 mb-5 rounded-lg bg-amber-soft px-3 py-2 text-xs text-amber-deep">Development mode: no email provider is configured. Share this link: <span className="select-all break-all font-mono">{devLink}</span></p> : null}
      </Panel>

      <Panel>
        <PanelHeader title="Members" description={members ? `${members.length} people` : undefined} />
        <Table>
          <thead><tr><Th>Person</Th><Th>Role</Th><Th>Joined</Th><Th>Email</Th></tr></thead>
          <tbody>
            {isLoading ? <tr><Td colSpan={4}><Skeleton className="h-32" /></Td></tr> : null}
            {members?.map((m) => {
              const name = fullName(m.user);
              const editable = m.role !== "OWNER" && m.user.id !== user?.id && (role === "OWNER" || m.role !== "ADMIN");
              return (
                <tr key={m.id}>
                  <Td><span className="flex items-center gap-3"><Avatar name={name} size={30} color="var(--color-ink-3)" /><span className="font-medium">{name}</span>{m.user.id === user?.id ? <Badge>You</Badge> : null}</span></Td>
                  <Td>{editable ? (
                    <Select value={m.role} className="h-8 w-40 text-[13px]" aria-label={`Role for ${name}`} onChange={async (e) => {
                      try { await updateRole({ orgId: orgId!, memberId: m.id, role: e.target.value as Role }).unwrap(); toast.success(`${name} is now ${ROLE_LABEL[e.target.value as Role]}`); } catch (er) { toast.error(errorMessage(er)); }
                    }}>{roles.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</Select>
                  ) : <Badge tone={m.role === "OWNER" ? "ink" : "neutral"}>{ROLE_LABEL[m.role]}</Badge>}</Td>
                  <Td className="text-[13px] text-muted">{d(m.joinedAt)}</Td>
                  <Td className="text-[13px] text-muted">{m.user.email}</Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </Panel>

      {invites?.length ? (
        <Panel>
          <PanelHeader title="Invitations" />
          <Table>
            <thead><tr><Th>Email</Th><Th>Role</Th><Th>Status</Th><Th>Expires</Th><Th /></tr></thead>
            <tbody>{invites.map((i) => (
              <tr key={i.id}>
                <Td><span className="flex items-center gap-2"><Mail className="size-4 text-muted" />{i.email}</span></Td>
                <Td className="text-[13px]">{ROLE_LABEL[i.role]}</Td>
                <Td><Badge tone={i.status === "PENDING" ? "amber" : i.status === "ACCEPTED" ? "pine" : "neutral"}>{i.status.toLowerCase()}</Badge></Td>
                <Td className="text-[13px] text-muted">{d(i.expiresAt)}</Td>
                <Td className="text-right">
                  {i.status !== "ACCEPTED" ? <Button size="sm" variant="ghost" icon={<RotateCw className="size-3.5" />} onClick={async () => { try { const r = await resend({ orgId: orgId!, id: i.id }).unwrap(); setDevLink(r.devInviteUrl ?? null); toast.success("Invitation re-sent"); } catch (e) { toast.error(errorMessage(e)); } }}>Resend</Button> : null}
                  {i.status === "PENDING" ? <Button size="sm" variant="ghost" icon={<X className="size-3.5" />} onClick={() => revoke({ orgId: orgId!, id: i.id }).unwrap().then(() => toast.success("Invitation revoked")).catch((e) => toast.error(errorMessage(e)))}>Revoke</Button> : null}
                </Td>
              </tr>
            ))}</tbody>
          </Table>
        </Panel>
      ) : null}
    </div>
  );
}
