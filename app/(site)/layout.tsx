import { Header } from '@/components/layout/Header';
import { Footer } from '@/components/layout/Footer';
import { ActivityTracker } from '@/components/layout/ActivityTracker';
import { getCourseTypes } from '@/lib/course-types';
import { SERVICES } from '@/lib/services';
import { siteGraph } from '@/lib/structured-data';
import { JsonLd } from '@/components/JsonLd';

const jsonLd = siteGraph(SERVICES);

export default async function SiteLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const courseTypes = await getCourseTypes();

  return (
    <div className="flex min-h-screen flex-col">
      <JsonLd data={jsonLd} />
      <Header courseTypes={courseTypes} />
      <main className="flex-1">{children}</main>
      <Footer />
      <ActivityTracker />
    </div>
  );
}
