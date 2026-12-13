import { AuthShell } from "@/components/AuthShell";

export default function SuspendedPage() {
  return (
    <AuthShell title="Account suspended">
      <p className="text-sm text-gray-600">This organization's QualiFlow account is suspended. Please contact your administrator or QualiFlow support.</p>
    </AuthShell>
  );
}
