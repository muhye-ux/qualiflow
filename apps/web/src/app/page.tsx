import Link from "next/link";
import { Badge, Button, Card, CardBody, CardHeader } from "@qualiflow/ui";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center gap-6 p-6">
      <div className="flex items-center gap-3">
        <div className="grid size-9 place-items-center rounded-lg bg-brand-500 font-bold text-white">Q</div>
        <span className="text-xl font-semibold">QualiFlow</span>
      </div>
      <h1 className="text-3xl font-semibold tracking-tight">Simplify Quality. Strengthen Suppliers.</h1>
      <p className="text-gray-600">
        Manage supplier quality, automate corrective actions, eliminate manual follow-ups, and gain complete visibility
        into supplier performance from one intelligent platform.
      </p>
      <Card>
        <CardHeader title="Early access" actions={<Badge tone="blue">In development</Badge>} />
        <CardBody className="text-sm text-gray-600">
          You can create your company account and invite your team today. Supplier management, incidents and SCARs
          are being added next.
        </CardBody>
      </Card>
      <div className="flex gap-2">
        <Link href="/signup"><Button variant="primary">Start free trial</Button></Link>
        <Link href="/signin"><Button>Sign in</Button></Link>
      </div>
    </main>
  );
}
