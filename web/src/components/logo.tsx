import Link from "next/link";
import { BrainCircuit } from "lucide-react";
import { cn } from "@/lib/utils";

export function Logo({ href = "/", className }: { href?: string; className?: string }) {
  return (
    <Link href={href} className={cn("flex items-center gap-2 font-semibold", className)}>
      <BrainCircuit className="size-6 text-primary" aria-hidden />
      <span>DocBrain</span>
    </Link>
  );
}

