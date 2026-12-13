import { Header } from "@/components/layout/header";
import { Footer } from "@/components/layout/footer";

export function ComingSoon({ title }: { title: string }) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Header />

      <main className="flex-1">
        <section className="mx-auto max-w-4xl px-6 py-16">
          <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">
            {title}
          </h1>

          <div className="mt-12 rounded-xl border border-border/60 bg-card px-6 py-20 text-center">
            <p className="text-4xl font-bold tracking-tight md:text-5xl">
              Coming soon!
            </p>
            <p className="mt-4 text-lg text-muted-foreground md:text-xl">
              This webpage is currently under construction.
            </p>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
