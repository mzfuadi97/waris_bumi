import AppShell from "../components/layout/app-shell";
import ReceiptsPage from "../features/receipts/page";

export default function ReceiptsRoute() {
  return (
    <AppShell>
      <ReceiptsPage />
    </AppShell>
  );
}
