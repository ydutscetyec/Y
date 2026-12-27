import type { Metadata } from "next";
import { AuthForm } from "@/components/auth/forms";

export const metadata: Metadata = { title: "Choose a new password", robots: { index: false } };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { error } = await searchParams;
  return <AuthForm mode="reset" notice={error ? { tone: "bad", text: "The password wasn't changed. Use at least 8 characters, the same in both boxes, or request a new link." } : null} />;
}
