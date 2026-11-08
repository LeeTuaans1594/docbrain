import { Suspense } from "react";
import type { Metadata } from "next";
import { isMockMode } from "@/server/env";
import { AuthForm } from "@/features/auth/components/auth-form";

export const metadata: Metadata = { title: "Đăng ký" };

export default function SignupPage() {
  return (
    <Suspense>
      <AuthForm mode="signup" demo={isMockMode} />
    </Suspense>
  );
}

