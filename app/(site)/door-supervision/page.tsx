import type { Metadata } from 'next';
import { socialMeta } from '@/lib/seo';
import { JsonLd } from '@/components/JsonLd';
import { breadcrumbs, courseSchema } from '@/lib/structured-data';
import { CoursePageTemplate } from '@/components/course/CoursePageTemplate';
import { DOOR_SUPERVISION_CONTENT } from '@/lib/course-content';
import { getPublicCourses } from '@/lib/courses';

export const metadata: Metadata = {
  title: DOOR_SUPERVISION_CONTENT.seo.title,
  description: DOOR_SUPERVISION_CONTENT.seo.description,
  alternates: { canonical: '/door-supervision' },
  ...socialMeta({ title: DOOR_SUPERVISION_CONTENT.seo.title, description: DOOR_SUPERVISION_CONTENT.seo.description, path: '/door-supervision' }),
};

export default async function DoorSupervisionPage() {
  const courses = await getPublicCourses('door_supervision');
  return (
    <>
      <JsonLd
        data={courseSchema({
          name: 'SIA Level 2 Award for Door Supervisors',
          description: DOOR_SUPERVISION_CONTENT.seo.description,
          path: '/door-supervision',
          image: DOOR_SUPERVISION_CONTENT.heroImage,
          courses,
        })}
      />
      <JsonLd data={breadcrumbs([{ name: 'Training', path: '/calendar' }, { name: 'SIA Level 2 Award for Door Supervisors', path: '/door-supervision' }])} />
      <CoursePageTemplate content={DOOR_SUPERVISION_CONTENT} courses={courses} />
    </>
  );
}
