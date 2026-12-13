import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { getDeps } from "@/server/container";
import { AuthForm } from "@/features/auth/components/auth-form";

export const metadata: Metadata = { title: "Đăng ký" };

async function SignupContent() {
  await connection();
  const deps = await getDeps();
  return <AuthForm mode="signup" demo={deps.mode === "mock"} fallbackReason={deps.fallbackReason} />;
}

export default function SignupPage() {
  return (
    <Suspense>
      <SignupContent />
    </Suspense>
  );
}
