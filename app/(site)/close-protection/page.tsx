import type { Metadata } from 'next';
import { socialMeta } from '@/lib/seo';
import { JsonLd } from '@/components/JsonLd';
import { breadcrumbs, courseSchema } from '@/lib/structured-data';
import { CoursePageTemplate } from '@/components/course/CoursePageTemplate';
import { CLOSE_PROTECTION_CONTENT } from '@/lib/course-content';
import { getPublicCourses } from '@/lib/courses';

export const metadata: Metadata = {
  title: CLOSE_PROTECTION_CONTENT.seo.title,
  description: CLOSE_PROTECTION_CONTENT.seo.description,
  alternates: { canonical: '/close-protection' },
  ...socialMeta({ title: CLOSE_PROTECTION_CONTENT.seo.title, description: CLOSE_PROTECTION_CONTENT.seo.description, path: '/close-protection' }),
};

export default async function CloseProtectionPage() {
  const courses = await getPublicCourses('close_protection');
  return (
    <>
      <JsonLd
        data={courseSchema({
          name: 'SIA Level 3 Certificate for Close Protection Operatives',
          description: CLOSE_PROTECTION_CONTENT.seo.description,
          path: '/close-protection',
          image: CLOSE_PROTECTION_CONTENT.heroImage,
          courses,
        })}
      />
      <JsonLd data={breadcrumbs([{ name: 'Training', path: '/calendar' }, { name: 'SIA Level 3 Certificate for Close Protection Operatives', path: '/close-protection' }])} />
      <CoursePageTemplate content={CLOSE_PROTECTION_CONTENT} courses={courses} />
    </>
  );
}
