/**
 * DownloadSourcePage — lets authorised admin users download the full project source ZIP.
 */
import { useState } from 'react';
import { Download, FileArchive, CheckCircle, BookOpen, Database, Code2, Package } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import PageHeader from '@/components/common/PageHeader';

const FILE_NAME = 'ilakiza-health-lab-source.zip';
// The ZIP lives in /tasks/ which is served as a static asset via the dev server.
// In production the file is bundled into the dist via the tasks copy step.
const ZIP_PATH = `/tasks/${FILE_NAME}`;

const CONTENTS = [
  { icon: Code2,      label: 'Frontend Source',    desc: '172 TypeScript / React files — all pages, components, hooks, contexts, utilities' },
  { icon: Database,   label: 'Database Migrations', desc: '43 ordered SQL migration files covering the full schema evolution' },
  { icon: Package,    label: 'Edge Functions',      desc: 'Supabase Edge Functions: SMS, WhatsApp, Google Drive backup, email backup' },
  { icon: BookOpen,   label: 'Documentation',       desc: 'README with install/run/build/deploy instructions + SCHEMA.md + MIGRATIONS.md' },
  { icon: FileArchive,label: '.env.example',        desc: 'All required environment variable keys — no sensitive values included' },
];

export default function DownloadSourcePage() {
  const [downloading, setDownloading] = useState(false);
  const [done, setDone]               = useState(false);

  const handleDownload = () => {
    setDownloading(true);
    const a = document.createElement('a');
    a.href     = ZIP_PATH;
    a.download = FILE_NAME;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => { setDownloading(false); setDone(true); }, 1200);
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <PageHeader
        icon={FileArchive}
        title="Download Source Code"
        subtitle="Complete project bundle — frontend, backend, schema, migrations and documentation"
      />

      {/* Main download card */}
      <Card>
        <CardHeader>
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div>
              <CardTitle className="text-base text-balance">ILAKIZA Health Lab System — Full Source Package</CardTitle>
              <CardDescription className="mt-1 text-pretty">
                A single ZIP containing every file needed to set up, run and deploy the system from scratch.
              </CardDescription>
            </div>
            <Badge variant="secondary" className="shrink-0 text-xs">v350 · Latest</Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          {/* Contents checklist */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {CONTENTS.map(({ icon: Icon, label, desc }) => (
              <div key={label} className="flex gap-3 p-3 rounded-lg bg-muted/40 border border-border">
                <div className="p-1.5 rounded-md bg-primary/10 shrink-0 h-fit">
                  <Icon className="h-4 w-4 text-primary" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold leading-snug">{label}</p>
                  <p className="text-xs text-muted-foreground text-pretty mt-0.5">{desc}</p>
                </div>
              </div>
            ))}
          </div>

          {/* File info */}
          <div className="flex items-center justify-between p-3 rounded-lg bg-muted/30 border border-dashed border-border text-sm">
            <div className="flex items-center gap-2 text-muted-foreground">
              <FileArchive className="h-4 w-4 shrink-0" />
              <span className="font-mono text-xs truncate">{FILE_NAME}</span>
            </div>
            <span className="text-xs text-muted-foreground shrink-0">~0.74 MB</span>
          </div>

          {/* Download button */}
          <Button
            size="lg"
            className="w-full gap-2 text-base font-semibold"
            onClick={handleDownload}
            disabled={downloading}
          >
            {done
              ? <><CheckCircle className="h-5 w-5" /> Downloaded!</>
              : downloading
                ? <><Download className="h-5 w-5 animate-bounce" /> Preparing…</>
                : <><Download className="h-5 w-5" /> Download Source Code</>
            }
          </Button>

          {done && (
            <p className="text-center text-sm text-muted-foreground">
              File saved as <span className="font-mono text-xs">{FILE_NAME}</span>. Extract and follow the README to get started.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Quick-start reminder */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-primary" /> Quick-start after extracting
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ol className="space-y-2 text-sm text-muted-foreground list-decimal list-inside">
            <li>Install Node.js ≥18 and <code className="text-xs bg-muted px-1 py-0.5 rounded">pnpm</code></li>
            <li>Copy <code className="text-xs bg-muted px-1 py-0.5 rounded">.env.example</code> → <code className="text-xs bg-muted px-1 py-0.5 rounded">.env</code> and fill in your Supabase URL + Anon key</li>
            <li>Run <code className="text-xs bg-muted px-1 py-0.5 rounded">pnpm install</code></li>
            <li>Apply migrations: <code className="text-xs bg-muted px-1 py-0.5 rounded">supabase db push</code> (or run each SQL file in order)</li>
            <li>Start dev server: <code className="text-xs bg-muted px-1 py-0.5 rounded">pnpm dev</code></li>
            <li>Build for production: <code className="text-xs bg-muted px-1 py-0.5 rounded">pnpm build</code></li>
          </ol>
          <p className="mt-3 text-xs text-muted-foreground">
            See <strong>README.md</strong> inside the ZIP for full deployment, Edge Function and role-permission documentation.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
