import Navigation from "../navigation/navigation";
import NavigationTabs from "../navigation/NavigationTabs";

export default function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <Navigation />
      <main className="mx-auto w-full max-w-6xl px-4 py-6">
        <NavigationTabs />
        <div className="mt-6">{children}</div>
      </main>
    </div>
  );
}
