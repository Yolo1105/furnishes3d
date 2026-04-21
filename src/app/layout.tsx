import "./globals.css";
import type { Metadata } from "next";
import { Toaster } from "sonner";
import { TopNav } from "@/components/shared/TopNav";
import { GlobalShortcuts } from "@/components/shared/GlobalShortcuts";
import { OnboardingTour } from "@/components/shared/OnboardingTour";
import { AnalyticsToggle } from "@/components/shared/AnalyticsToggle";
import { ProjectDrawerProvider } from "@/components/shared/ProjectDrawerProvider";

export const metadata: Metadata = {
  title: "Super Studio",
  description: "Generate, edit, plan, and budget interior designs",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <ProjectDrawerProvider>
          <TopNav />
          <GlobalShortcuts />
          <OnboardingTour />
          <AnalyticsToggle />
          <Toaster
            position="bottom-center"
            duration={3500}
            toastOptions={{
              style: {
                background: "#FDF8F3",
                color: "#5C4A3A",
                border: "1px solid #E8DDD0",
                fontSize: 12,
                fontFamily: "'Plus Jakarta Sans', Inter, system-ui, sans-serif",
              },
              className: "super-studio-toast",
            }}
          />
          <div style={{ paddingTop: 40, height: "100vh" }}>{children}</div>
        </ProjectDrawerProvider>
      </body>
    </html>
  );
}
