import AppShell from "../components/layout/app-shell";
import BillsPage from "../features/bills/page";

export default function BillsRoute() {
  return (
    <AppShell>
      <BillsPage />
    </AppShell>
  );
}
