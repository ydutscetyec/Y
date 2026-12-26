"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { Notice } from "@/components/ui/misc";
import { saveProfile } from "@/lib/server/profile-actions";

export function ProfileForm({ user }: { user: { name: string; phone: string; email: string } }) {
  const [state, action, busy] = useActionState(saveProfile, {});
  return (
    <form action={action} className="grid max-w-lg gap-5">
      {state.error && <Notice tone="bad">{state.error}</Notice>}
      {state.message && <Notice tone="ok">{state.message}</Notice>}
      <Field id="name" label="Full name"><Input id="name" name="name" autoComplete="name" defaultValue={user.name} required /></Field>
      <Field id="phone" label="Contact number" optional><Input id="phone" name="phone" type="tel" autoComplete="tel" defaultValue={user.phone} placeholder="0917 123 4567" /></Field>
      <Field id="email" label="Email" hint="Contact us to change the email on your account."><Input id="email" value={user.email} disabled readOnly /></Field>
      <Button type="submit" loading={busy} className="justify-self-start">Save profile</Button>
    </form>
  );
}
