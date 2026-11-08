import { Suspense } from "react";
import type { Metadata } from "next";
import { isMockMode } from "@/server/env";
import { AuthForm } from "@/features/auth/components/auth-form";

export const metadata: Metadata = { title: "Đăng nhập" };

export default function LoginPage() {
  return (
    <Suspense>
      <AuthForm mode="login" demo={isMockMode} />
    </Suspense>
  );
}

