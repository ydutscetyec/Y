import type { Metadata } from "next";
import { AuthForm } from "@/components/auth/forms";

export const metadata: Metadata = { title: "Reset your password", robots: { index: false } };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { error } = await searchParams;
  return <AuthForm mode="forgot" notice={error ? { tone: "bad", text: "That reset link has expired or was already used. Enter your email to get a new one." } : null} />;
}
