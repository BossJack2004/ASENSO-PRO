"use client";

import { useApi } from "@/lib/api";
import { manilaTime } from "@/lib/format";
import { Card, PageHeader, Table } from "@/components/ui";

const GUIDES = [
  ["Activate a license and register a terminal", "In the POS app: Settings → Cloud & sync → Join existing account. The terminal keeps its own receipt numbers."],
  ["Work offline", "Sales, receipts, shifts and stock keep working without internet. The app uploads everything when the connection returns. Do not uninstall the app while it shows pending uploads."],
  ["Set up a printer", "Pair the printer with the tablet first. If it installs an Android print service, choose it from Print on the receipt screen. 58 mm and 80 mm paper are supported."],
  ["Back up a standalone tablet", "Settings → Backup → Back up and share. Save the file to Google Drive or email it to yourself daily."],
  ["Restore a backup", "Settings → Backup → Restore. The app checks the file first and keeps a copy of the current data before replacing it."],
];

export default function DownloadsPage() {
  const latest = useApi<any[]>("/app/versions/latest");
  const history = useApi<any[]>("/app/versions/history");
  return (
    <div className="space-y-6">
      <PageHeader title="Download center" description="Installers for each platform and setup guides." />
      <Card title="Latest versions">
        <Table rows={latest.data} empty="No releases published yet" columns={[{ key: "platform", header: "Platform" }, { key: "version", header: "Version" }, { key: "min_supported", header: "Oldest supported" }, { key: "released_at", header: "Released", render: (r) => manilaTime(r.released_at) }, { key: "download_url", header: "", render: (r) => (r.download_url ? <a className="text-emerald-800 underline" href={r.download_url}>Download</a> : "Store listing pending") }]} />
      </Card>
      <Card title="Guides">
        <dl className="space-y-3 text-sm">{GUIDES.map(([t, d]) => <div key={t}><dt className="font-medium">{t}</dt><dd className="text-stone-600">{d}</dd></div>)}</dl>
      </Card>
      <Card title="Release notes">
        {history.data?.map((v) => <div key={`${v.platform}-${v.version}`} className="mb-3 text-sm"><b>{v.platform} {v.version}</b> · {manilaTime(v.released_at)}<p className="whitespace-pre-line text-stone-600">{v.release_notes}</p></div>)}
      </Card>
    </div>
  );
}
