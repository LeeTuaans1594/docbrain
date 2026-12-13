import Link from "next/link";
import { BrainCircuit } from "lucide-react";
import { cn } from "@/lib/utils";

export function Logo({ href = "/", className }: { href?: string; className?: string }) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex min-h-8 items-center gap-2 rounded-lg py-0.5 font-semibold tracking-tight text-foreground transition-opacity hover:opacity-90",
        className,
      )}
    >
      <span className="flex size-7 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-2xs">
        <BrainCircuit className="size-4" aria-hidden />
      </span>
      <span className="text-[15px] font-bold">DocBrain</span>
    </Link>
  );
}
