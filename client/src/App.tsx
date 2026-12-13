import { BrowserRouter, Route, Routes } from "react-router";
import { ThemeProvider } from "@/theme/ThemeProvider";

/**
 * Minimal Stage 1 technical foundation shell.
 * Actual application pages, dashboards, and booking routes will be built in Stage 2+.
 */
function FoundationReadyShell() {
  return (
    <main className="wg-container flex min-h-dvh items-center justify-center py-12">
      <section className="w-full max-w-xl rounded-lg border border-border bg-card p-6 sm:p-8">
        <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted-foreground">
          Stage 1 · Technical Foundation
        </p>
        <h1 className="mt-3 text-2xl font-semibold text-foreground sm:text-3xl">
          Warrior Gym Platform Shell
        </h1>
        <p className="mt-3 text-sm text-muted-foreground">
          React, Vite, TypeScript, Tailwind CSS, GSAP, React Router, and shadcn/React Bits
          registries are initialized. Application pages and features are pending Stage 2.
        </p>
      </section>
    </main>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <BrowserRouter>
        <Routes>
          <Route path="*" element={<FoundationReadyShell />} />
        </Routes>
      </BrowserRouter>
    </ThemeProvider>
  );
}

export default App;
