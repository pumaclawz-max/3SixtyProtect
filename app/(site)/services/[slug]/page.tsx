import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { socialMeta } from '@/lib/seo';
import { ServicePageTemplate } from '@/components/service/ServicePageTemplate';
import { DETAIL_SERVICES, getDetailService } from '@/lib/services';
import { JsonLd } from '@/components/JsonLd';
import { breadcrumbs, serviceSchema } from '@/lib/structured-data';

export function generateStaticParams(): { slug: string }[] {
  return DETAIL_SERVICES.map((s) => ({ slug: s.slug }));
}

export async function generateMetadata(
  props: {
    params: Promise<{ slug: string }>;
  }
): Promise<Metadata> {
  const params = await props.params;
  const s = getDetailService(params.slug);
  if (!s) return {};
  const title = s.seo?.title ?? `${s.name} Services London`;
  const description = s.seo?.description ?? s.heroBlurb;
  return {
    title,
    description,
    alternates: { canonical: '/services/' + s.slug },
    ...socialMeta({ title, description, path: '/services/' + s.slug }),
  };
}

export default async function Page(props: { params: Promise<{ slug: string }> }) {
  const params = await props.params;
  const s = getDetailService(params.slug);
  if (!s) notFound();
  return (
    <>
      <JsonLd data={serviceSchema(s)} />
      <JsonLd data={breadcrumbs([{ name: 'Services', path: '/services' }, { name: s.name, path: s.href }])} />
      <ServicePageTemplate service={s} />
    </>
  );
}
