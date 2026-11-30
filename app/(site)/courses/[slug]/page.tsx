import type { Metadata } from 'next';
import { socialMeta } from '@/lib/seo';
import { notFound } from 'next/navigation';
import { CourseOverviewTemplate } from '@/components/course/CourseOverviewTemplate';
import { COURSE_OVERVIEWS, getCourseOverviewBySlug } from '@/lib/course-overviews';
import { getPublicCourses } from '@/lib/courses';
import { getCourseTypes } from '@/lib/course-types';
import { courseTypeLabel, courseTypeShortLabel } from '@/lib/constants';
import { JsonLd } from '@/components/JsonLd';
import { breadcrumbs, courseSchema } from '@/lib/structured-data';

export function generateStaticParams() {
  return COURSE_OVERVIEWS.map(({ slug }) => ({ slug }));
}

export async function generateMetadata(
  props: {
    params: Promise<{ slug: string }>;
  }
): Promise<Metadata> {
  const params = await props.params;
  const overview = getCourseOverviewBySlug(params.slug);
  if (!overview) return {};
  return {
    title: overview.seo.title,
    description: overview.seo.description,
    alternates: { canonical: `/courses/${overview.slug}` },
    ...socialMeta({ title: overview.seo.title, description: overview.seo.description, path: `/courses/${overview.slug}` }),
  };
}

export default async function CourseOverviewPage(
  props: {
    params: Promise<{ slug: string }>;
  }
) {
  const params = await props.params;
  const overview = getCourseOverviewBySlug(params.slug);
  if (!overview) notFound();

  // Labels come from course_types so owner renames carry through to the page.
  const [types, courses] = await Promise.all([
    getCourseTypes(),
    getPublicCourses(overview.key),
  ]);

  const label = courseTypeLabel(overview.key, types);
  return (
    <>
    <JsonLd
      data={courseSchema({
        name: label,
        description: overview.seo.description,
        path: `/courses/${overview.slug}`,
        image: overview.heroImage,
        courses,
      })}
    />
    <JsonLd data={breadcrumbs([{ name: 'Training', path: '/calendar' }, { name: label, path: `/courses/${overview.slug}` }])} />
    <CourseOverviewTemplate
      overview={overview}
      typeLabel={courseTypeLabel(overview.key, types)}
      typeShortLabel={courseTypeShortLabel(overview.key, types)}
      courses={courses}
    />
    </>
  );
}
