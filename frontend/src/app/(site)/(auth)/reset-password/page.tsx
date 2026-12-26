import type { Metadata } from "next";
import { AuthForm } from "@/components/auth/forms";

export const metadata: Metadata = { title: "Choose a new password", robots: { index: false } };
export default function Page() {
  return <AuthForm mode="reset" />;
}
