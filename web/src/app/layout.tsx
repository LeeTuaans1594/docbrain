import type { Metadata } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";

const fontSans = Plus_Jakarta_Sans({
  variable: "--font-sans-app",
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
});

const fontMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: { default: "DocBrain · Không gian học tập thông minh với AI", template: "%s · DocBrain" },
  description:
    "Phân tích tài liệu học thuật (PDF, Word, PowerPoint, Markdown) bằng AI: hỏi đáp có trích dẫn nguồn, tóm tắt, trắc nghiệm, flashcard SM-2 và sơ đồ tư duy.",
};

const THEME_INIT_SCRIPT = `(function(){try{var raw=localStorage.getItem("docbrain-theme");var valid=["paper","sage","nordic","dark"];var t=raw==="light"?"paper":(valid.indexOf(raw)!==-1?raw:"paper");var d=document.documentElement;d.setAttribute("data-theme",t);d.classList.toggle("dark",t==="dark");}catch(e){}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="vi"
      data-theme="paper"
      suppressHydrationWarning
      className={`${fontSans.variable} ${fontMono.variable} h-full bg-background font-sans text-foreground antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col bg-background font-sans text-foreground selection:bg-primary/18 selection:text-foreground">
        <TooltipProvider>
          {children}
          <Toaster richColors position="top-right" />
        </TooltipProvider>
      </body>
    </html>
  );
}
