import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { hasRole } from "@/lib/format";
import type { UserRole } from "@/lib/types";
import { RoleEditor } from "./RoleEditor";
import { AddUserForm } from "./AddUserForm";
import { DeleteUserButton } from "./DeleteUserButton";

export const dynamic = "force-dynamic";

export default async function AdminUsersPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user!.id).single();
  if (!hasRole(profile?.role, "admin")) redirect("/");

  const { data: users } = await supabase
    .from("profiles").select("id, full_name, email, role, created_at").order("created_at");

  return (
    <div className="w-full max-w-[1400px] mx-auto px-6 py-6">
      <p className="eyebrow">Admin</p>
      <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold mt-0.5 mb-2">User Management</h1>
      <p className="text-sm text-ink-soft mb-6">
        Create a new teammate&rsquo;s account below, or manage roles for existing users in the table.
      </p>

      <AddUserForm />

      <div className="rounded-xl border border-line bg-surface overflow-hidden shadow-card">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line bg-paper/60">
              <Th>Name</Th><Th>Email</Th><Th>Role</Th><Th>{""}</Th>
            </tr>
          </thead>
          <tbody>
            {(users ?? []).map(u => (
              <tr key={u.id} className="border-b border-line last:border-0">
                <Td>{u.full_name || "—"}</Td>
                <Td mono>{u.email}</Td>
                <Td>
                  <RoleEditor userId={u.id} currentRoles={u.role as UserRole[]} isSelf={u.id === user!.id} />
                </Td>
                <Td>
                  <DeleteUserButton userId={u.id} email={u.email} isSelf={u.id === user!.id} />
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Th({ children }: { children: React.ReactNode }) {
  return <th className="eyebrow px-4 py-3 font-normal text-left">{children}</th>;
}
function Td({ children, mono }: { children: React.ReactNode; mono?: boolean }) {
  return <td className={`px-4 py-3 ${mono ? "font-mono text-xs" : ""}`}>{children}</td>;
}
